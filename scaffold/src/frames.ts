import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { ffmpeg, partNumbers } from './media.js';
import { parseMarkers } from './placement.js';

/**
 * For QA: a frame at the start, middle and end of every beat, from the
 * 1080p part videos (or the voiced ones with --voiced), into qa-frames/.
 *
 *   pnpm frames <run folder> [--voiced]
 */
const dir = process.argv[2];
if (dir === undefined) {
  process.stderr.write('usage: pnpm frames <run folder> [--voiced]\n');
  process.exit(2);
}
const runDir = resolve(dir);
const suffix = process.argv.includes('--voiced') ? '.voiced.mp4' : '.mp4';
const out = join(runDir, 'qa-frames');
mkdirSync(out, { recursive: true });
let count = 0;
for (const n of partNumbers(readdirSync(runDir), '.markers.json')) {
  const file = join(runDir, `part-${String(n)}.markers.json`);
  const { beats } = parseMarkers(readFileSync(file, 'utf8'), file);
  const video = join(runDir, `part-${String(n)}${suffix}`);
  for (const beat of beats) {
    const points = { start: beat.start + 0.2, mid: (beat.start + beat.end) / 2, end: Math.max(beat.start, beat.end - 0.2) };
    for (const [name, at] of Object.entries(points)) {
      ffmpeg(['-ss', at.toFixed(3), '-i', video, '-frames:v', '1', join(out, `beat-${beat.id}-${name}.png`)]);
      count += 1;
    }
  }
}
process.stdout.write(`${String(count)} frames in ${out}\n`);
