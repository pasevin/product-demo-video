import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { holdsFor, parseBeatSheet, parseDurations, type Mode } from './beat-sheet.js';
import { runFolder } from './config.js';
import { PARTS } from './parts/index.js';
import { runParts } from './runner.js';
import { loadTimings } from './timings.js';

const USAGE = `usage:
  pnpm shots  [--part N] [--mode voiced|silent] [--captions] [options]
  pnpm record [--part N] [--voice DIR | --mode silent [--captions]] [options]

  --voice DIR        voiced: hold each beat for its clip in DIR/durations.json + the breath
  --mode silent      no audio: holds from the beat sheet (Hold column, or reading pace)
  --captions         show each beat's Caption in the overlay
  --part N           film only part N (earlier parts run first, unfilmed); repeatable
  --no-title-cards   leave out the 2 s title cards
  --headed           show the browser window (keep it at full size)
  --beat-sheet FILE  default beat-sheet.md
  --out DIR          default $DEMO_OUT or ~/demo-videos, one folder per run
`;

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    shots: { type: 'boolean', default: false },
    record: { type: 'boolean', default: false },
    voice: { type: 'string' },
    mode: { type: 'string' },
    captions: { type: 'boolean', default: false },
    part: { type: 'string', multiple: true },
    'no-title-cards': { type: 'boolean', default: false },
    headed: { type: 'boolean', default: false },
    'beat-sheet': { type: 'string', default: 'beat-sheet.md' },
    out: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

function fail(message: string): never {
  process.stderr.write(`${message}\n\n${USAGE}`);
  process.exit(2);
}

if (values.help) {
  process.stdout.write(USAGE);
  process.exit(0);
}
if (values.shots === values.record) fail('give one of --shots or --record');
const kind = values.record ? 'record' : 'shots';

const modeFlag = values.mode;
if (modeFlag !== undefined && modeFlag !== 'voiced' && modeFlag !== 'silent') fail(`--mode takes voiced or silent, not "${modeFlag}"`);
if (modeFlag === 'silent' && values.voice !== undefined) fail('--voice is for voiced mode');
if (kind === 'record' && modeFlag === undefined && values.voice === undefined) fail('record needs --voice DIR (voiced) or --mode silent');
const mode: Mode = values.voice !== undefined ? 'voiced' : (modeFlag ?? 'voiced');

const timings = loadTimings(resolve('timings.json'));
const beats = parseBeatSheet(readFileSync(resolve(values['beat-sheet']), 'utf8'));
const durationsFile = values.voice === undefined ? null : join(resolve(values.voice), 'durations.json');
const holds = holdsFor({
  beats,
  mode,
  ...(durationsFile === null ? {} : { durations: parseDurations(readFileSync(durationsFile, 'utf8'), durationsFile) }),
  breathSeconds: timings.voiceBreathMs / 1000,
});

const selected = values.part === undefined ? PARTS.map((part) => part.number) : values.part.map(Number);
for (const n of selected) if (!PARTS.some((part) => part.number === n)) fail(`there is no part ${String(n)}`);
for (const part of PARTS) {
  if (!beats.some((beat) => beat.part === part.number)) fail(`the beat sheet has no beats for part ${String(part.number)}`);
}

const outDir = resolve(values.out ?? runFolder(kind === 'shots' ? 'shots' : mode));
process.stdout.write(`writing to ${outDir}\n`);
const results = await runParts({
  kind,
  mode,
  parts: PARTS,
  selected,
  beats,
  holds,
  timings,
  captions: values.captions,
  titleCards: !values['no-title-cards'],
  headless: !values.headed,
  outDir,
});
const failed = results.find((result) => result.failure !== null);
if (failed !== undefined) process.exit(1);
process.stdout.write(kind === 'shots' ? `look at ${join(outDir, 'contact-sheet.png')} and shots-report.md\n` : `parts and full cuts in ${outDir}\n`);
