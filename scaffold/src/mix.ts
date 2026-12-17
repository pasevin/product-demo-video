import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { parseDurations } from './beat-sheet.js';
import { LOUDNESS, SAMPLE_RATE } from './config.js';
import { TRACK_LIMITER, measure, normalise } from './loudness.js';
import { durationOf, ffmpeg, joinFiles, partNumbers } from './media.js';
import { parseMarkers, place } from './placement.js';

/**
 * Two ways to put sound on a recorded run:
 *
 *   pnpm mix <run> [--audio DIR]   voiced: one clip per beat (DIR/<beat>.mp3|wav, DIR/durations.json),
 *                                  each normalised alone, placed at its beat's spoken time.
 *   pnpm mix <run> --track FILE    a narration you recorded yourself over the silent full.mp4,
 *                                  normalised as one track.
 *
 * Both: -16 LUFS, true peak -1.5 dBTP, a gentle limiter, 48 kHz AAC, picture
 * copied (not re-encoded), 1080p and 4K. Writes loudness.md.
 */

const AUDIO = ['-ar', String(SAMPLE_RATE), '-ac', '2', '-c:a', 'aac', '-b:a', '192k'];

function mux(video: string, audio: string, output: string): void {
  ffmpeg(['-i', video, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', output]);
}

function clipFor(audioDir: string, beat: string): string {
  for (const extension of ['wav', 'mp3', 'm4a']) {
    const file = join(audioDir, `${beat}.${extension}`);
    if (existsSync(file)) return file;
  }
  throw new Error(`durations.json names beat ${beat} but ${audioDir} has no ${beat}.wav, .mp3 or .m4a`);
}

function voiced(runDir: string, audioDir: string): string[] {
  const durationsFile = join(audioDir, 'durations.json');
  const durations = parseDurations(readFileSync(durationsFile, 'utf8'), durationsFile);
  const parts = partNumbers(readdirSync(runDir), '.markers.json');
  if (parts.length === 0) throw new Error(`no part-N.markers.json in ${runDir}`);
  const work = join(runDir, '.mix');
  mkdirSync(work, { recursive: true });
  const rows: string[] = [];
  const out: Record<'hd' | 'uhd', string[]> = { hd: [], uhd: [] };
  try {
    for (const n of parts) {
      const file = join(runDir, `part-${String(n)}.markers.json`);
      const markers = parseMarkers(readFileSync(file, 'utf8'), file);
      const hd = join(runDir, `part-${String(n)}.mp4`);
      const length = durationOf(hd);
      const placed = place(markers.beats, durations, length);
      for (const clip of placed) {
        const verdict = clip.spare < 0 ? `OVERLAPS the next beat by ${(-clip.spare).toFixed(2)} s` : `${clip.spare.toFixed(2)} s spare`;
        process.stdout.write(`part ${String(n)} · ${clip.beat} at ${clip.at.toFixed(2)} s for ${clip.seconds.toFixed(2)} s: ${verdict}\n`);
      }
      // A part with no clip still gets a silent track, so every part joins alike.
      const inputs: string[] = [];
      const filters: string[] = [];
      placed.forEach((clip, index) => {
        const normalised = join(work, `clip-${clip.beat}.wav`);
        const level = normalise(clipFor(audioDir, clip.beat), normalised);
        rows.push(`| ${clip.beat} | ${level.before.integrated.toFixed(1)} | ${level.after.integrated.toFixed(1)} | ${level.after.truePeak.toFixed(1)} | ${clip.spare.toFixed(2)} |`);
        inputs.push('-i', normalised);
        filters.push(`[${String(index)}:a]adelay=delays=${String(Math.round(clip.at * 1000))}:all=1[c${String(index)}]`);
      });
      const fade = markers.fadeOut === null ? '' : `,afade=t=out:st=${markers.fadeOut.start.toFixed(3)}:d=${String(markers.fadeOut.seconds)}`;
      const silence = `anullsrc=r=${String(SAMPLE_RATE)}:cl=mono`;
      const mixed =
        placed.length === 0
          ? `${silence},atrim=0:${length.toFixed(3)}[voice]`
          : `${placed.map((_, index) => `[c${String(index)}]`).join('')}amix=inputs=${String(placed.length)}:normalize=0:dropout_transition=0,${TRACK_LIMITER},apad,atrim=0:${length.toFixed(3)}${fade}[voice]`;
      const track = join(work, `voice-${String(n)}.m4a`);
      ffmpeg([...inputs, '-filter_complex', [...filters, mixed].join(';'), '-map', '[voice]', ...AUDIO, '-t', length.toFixed(3), track]);
      const voicedHd = join(runDir, `part-${String(n)}.voiced.mp4`);
      mux(hd, track, voicedHd);
      out.hd.push(voicedHd);
      const master = join(runDir, `part-${String(n)}.4k.mp4`);
      if (existsSync(master)) {
        const voicedUhd = join(runDir, `part-${String(n)}.4k.voiced.mp4`);
        mux(master, track, voicedUhd);
        out.uhd.push(voicedUhd);
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  const outputs = [...out.hd, ...out.uhd];
  const full = join(runDir, 'full.voiced.mp4');
  joinFiles(out.hd, full, runDir);
  outputs.push(full);
  if (out.uhd.length === out.hd.length) {
    joinFiles(out.uhd, join(runDir, 'full.4k.voiced.mp4'), runDir);
    outputs.push(join(runDir, 'full.4k.voiced.mp4'));
  }
  report(runDir, full, ['| Beat | Clip (LUFS) | Placed (LUFS) | Placed true peak (dBTP) | Spare before next beat (s) |', '| --- | --- | --- | --- | --- |', ...rows]);
  return outputs;
}

function narrated(runDir: string, trackFile: string): string[] {
  if (!existsSync(join(runDir, 'full.mp4'))) throw new Error(`${runDir} has no full.mp4; record the run first (pnpm record --mode silent)`);
  if (!existsSync(trackFile)) throw new Error(`no narration file at ${trackFile}`);
  const work = join(runDir, '.mix');
  mkdirSync(work, { recursive: true });
  const outputs: string[] = [];
  try {
    const normalised = join(work, 'narration.wav');
    const level = normalise(trackFile, normalised, 2);
    const track = join(work, 'narration.m4a');
    const length = durationOf(join(runDir, 'full.mp4'));
    ffmpeg(['-i', normalised, '-af', `${TRACK_LIMITER},apad,atrim=0:${length.toFixed(3)}`, ...AUDIO, '-t', length.toFixed(3), track]);
    for (const [video, output] of [['full.mp4', 'full.narrated.mp4'], ['full.4k.mp4', 'full.4k.narrated.mp4']] as const) {
      if (!existsSync(join(runDir, video))) continue;
      mux(join(runDir, video), track, join(runDir, output));
      outputs.push(join(runDir, output));
    }
    report(runDir, join(runDir, 'full.narrated.mp4'), [`Narration as recorded: ${level.before.integrated.toFixed(1)} LUFS; normalised: ${level.after.integrated.toFixed(1)} LUFS, ${level.after.truePeak.toFixed(1)} dBTP.`]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return outputs;
}

function report(runDir: string, full: string, lines: readonly string[]): void {
  const final = measure(full);
  const text = [
    '# Loudness',
    '',
    ...lines,
    '',
    `Target: ${String(LOUDNESS.integrated)} LUFS, true peak ${String(LOUDNESS.truePeak)} dBTP. Full cut: ${final.integrated.toFixed(1)} LUFS integrated, ${final.truePeak.toFixed(1)} dBTP true peak.`,
    '',
  ].join('\n');
  writeFileSync(join(runDir, 'loudness.md'), text);
  process.stdout.write(text);
}

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: { audio: { type: 'string' }, track: { type: 'string' } },
  allowPositionals: true,
});
const dir = positionals[0];
if (dir === undefined) {
  process.stderr.write('usage: pnpm mix <run folder> [--audio DIR]\n       pnpm mix <run folder> --track my-narration.wav\n');
  process.exit(2);
}
const runDir = resolve(dir);
const outputs = values.track === undefined ? voiced(runDir, resolve(values.audio ?? join(runDir, 'audio'))) : narrated(runDir, resolve(values.track));
for (const output of outputs) process.stdout.write(`${output}\n`);
