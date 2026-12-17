import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { lineProblems, parseBeatSheet, speechSeconds } from './beat-sheet.js';
import { durationOf } from './media.js';
import { Secret, SecretGuard } from './secret.js';

/**
 * Optional. Generates one clip per spoken beat through the ElevenLabs REST
 * API, then durations.json for the recorder and voice-report.md.
 *
 * Every line is sent to ElevenLabs. Check with your company before using it;
 * a script about private or client work probably cannot go through it.
 *
 *   pnpm voice <beat-sheet.md> <out dir> --dry-run   counts characters; sends nothing
 *   pnpm voice <beat-sheet.md> <out dir>             generates the clips that are not there yet
 *   pnpm voice <beat-sheet.md> <out dir> --only 1.2  just these beats (delete the old clip first)
 *
 * Env: ELEVENLABS_API_KEY_FILE (a file holding only the key, mode 600),
 * ELEVENLABS_VOICE_ID. Settings in voice.json. The key is never printed,
 * logged or written: error bodies are masked before they are shown.
 */

const API = 'https://api.elevenlabs.io/v1/text-to-speech';

interface VoiceConfig {
  readonly modelId: string;
  readonly outputFormat: string;
  readonly voiceSettings: Readonly<Record<string, number>>;
}

function loadConfig(file: string): VoiceConfig {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null) throw new Error(`${file}: not an object`);
  const modelId: unknown = Reflect.get(parsed, 'modelId');
  const outputFormat: unknown = Reflect.get(parsed, 'outputFormat');
  const settings: unknown = Reflect.get(parsed, 'voiceSettings');
  if (typeof modelId !== 'string' || typeof outputFormat !== 'string') throw new Error(`${file}: modelId and outputFormat must be strings`);
  if (!/^(mp3|pcm|wav)_/u.test(outputFormat)) throw new Error(`${file}: outputFormat must be an mp3_, pcm_ or wav_ format`);
  if (typeof settings !== 'object' || settings === null) throw new Error(`${file}: voiceSettings must be an object`);
  const voiceSettings: Record<string, number> = {};
  for (const [key, value] of Object.entries(settings)) {
    if (typeof value !== 'number') throw new Error(`${file}: voiceSettings.${key} must be a number`);
    voiceSettings[key] = value;
  }
  return { modelId, outputFormat, voiceSettings };
}

/** Reads the key from the file the env var names. Warns, without the key, if others can read the file. */
function readKey(): Secret {
  const path = process.env['ELEVENLABS_API_KEY_FILE'];
  if (path === undefined || path === '') throw new Error('set ELEVENLABS_API_KEY_FILE to the path of a file holding only your API key');
  if ((statSync(path).mode & 0o077) !== 0) process.stderr.write(`warning: ${path} is readable by other users; run chmod 600 on it\n`);
  return new Secret(readFileSync(path, 'utf8'), 'ElevenLabs API key');
}

/** Raw PCM (16-bit mono) wrapped in a WAV header. */
function wav(pcm: Uint8Array, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

const extensionOf = (format: string): string => (format.startsWith('mp3_') ? 'mp3' : 'wav');
const existing = (dir: string, beat: string): string | null => ['wav', 'mp3'].map((ext) => join(dir, `${beat}.${ext}`)).find((file) => existsSync(file)) ?? null;

async function speak(input: { readonly text: string; readonly file: string; readonly voiceId: string; readonly config: VoiceConfig; readonly key: Secret; readonly guard: SecretGuard }): Promise<void> {
  const url = `${API}/${encodeURIComponent(input.voiceId)}?output_format=${encodeURIComponent(input.config.outputFormat)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'xi-api-key': input.key.reveal(), 'Content-Type': 'application/json', Accept: 'audio/*' },
    body: JSON.stringify({ text: input.text, model_id: input.config.modelId, voice_settings: input.config.voiceSettings }),
  });
  if (!response.ok) throw new Error(`ElevenLabs answered ${String(response.status)}: ${input.guard.mask(await response.text())}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const pcmRate = /^pcm_(\d+)$/u.exec(input.config.outputFormat)?.[1];
  writeFileSync(input.file, pcmRate === undefined ? bytes : wav(bytes, Number(pcmRate)));
}

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: { 'dry-run': { type: 'boolean', default: false }, only: { type: 'string' }, config: { type: 'string', default: 'voice.json' } },
  allowPositionals: true,
});
const [sheetArg, outArg] = positionals;
if (sheetArg === undefined || outArg === undefined) {
  process.stderr.write('usage: pnpm voice <beat-sheet.md> <out dir> [--dry-run] [--only 1.1,1.2] [--config voice.json]\n');
  process.exit(2);
}
const outDir = resolve(outArg);
const only = values.only?.split(',').map((beat) => beat.trim());
const lines = parseBeatSheet(readFileSync(resolve(sheetArg), 'utf8')).flatMap((beat) => (beat.voiceover === null || (only !== undefined && !only.includes(beat.id)) ? [] : [{ beat: beat.id, text: beat.voiceover }]));

const problems = lines.flatMap(({ beat, text }) => lineProblems(text).map((problem) => `${beat}: ${problem}`));
if (problems.length > 0) {
  process.stderr.write(`fix these lines first:\n${problems.join('\n')}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const todo = lines.filter(({ beat }) => existing(outDir, beat) === null);
const characters = todo.reduce((sum, { text }) => sum + text.length, 0);
process.stdout.write(`${String(lines.length)} spoken beats, ${String(todo.length)} to generate, ${String(characters)} characters to send.\n`);
for (const { beat, text } of todo) process.stdout.write(`  ${beat}  ${String(text.length)} chars  ${text}\n`);

if (values['dry-run']) {
  process.stdout.write('Dry run: nothing sent. Check the price for these characters on your plan before you generate.\n');
  process.exit(0);
}

if (todo.length > 0) {
  const voiceId = process.env['ELEVENLABS_VOICE_ID'];
  if (voiceId === undefined || voiceId === '') throw new Error('set ELEVENLABS_VOICE_ID');
  const config = loadConfig(resolve(values.config));
  const key = readKey();
  const guard = new SecretGuard();
  guard.hold(key);
  for (const { beat, text } of todo) {
    // One call per clip and no automatic retry: every call is billed.
    const file = join(outDir, `${beat}.${extensionOf(config.outputFormat)}`);
    await speak({ text, file, voiceId, config, key, guard });
    process.stdout.write(`  wrote ${file}\n`);
  }
}

// durations.json for every clip in the folder, and a report that flags odd lengths.
const all = parseBeatSheet(readFileSync(resolve(sheetArg), 'utf8')).filter((beat) => beat.voiceover !== null);
const durations: Record<string, number> = {};
const rows: string[] = [];
for (const beat of all) {
  const file = existing(outDir, beat.id);
  if (file === null || beat.voiceover === null) continue;
  const seconds = Math.round(durationOf(file) * 100) / 100;
  durations[beat.id] = seconds;
  const expected = speechSeconds(beat.voiceover);
  // About twice as long as expected usually means the model repeated itself.
  const flag = seconds > expected * 1.8 ? 'TOO LONG: listen, it may repeat itself' : seconds < expected * 0.4 ? 'TOO SHORT: listen, it may be cut' : '';
  rows.push(`| ${beat.id} | ${seconds.toFixed(2)} | ${expected.toFixed(2)} | ${flag} |`);
}
writeFileSync(join(outDir, 'durations.json'), `${JSON.stringify(durations, null, 2)}\n`);
writeFileSync(
  join(outDir, 'voice-report.md'),
  ['# Voice clips', '', '| Beat | Clip (s) | Expected at reading pace (s) | Check |', '| --- | --- | --- | --- |', ...rows, '', 'Listen to every clip: mispronounced terms, tags read aloud, repeated openings.', ''].join('\n'),
);
process.stdout.write(`durations.json and voice-report.md in ${outDir}\n`);
