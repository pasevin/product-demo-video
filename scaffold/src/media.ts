import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function ffmpeg(args: readonly string[]): string {
  return execFileSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', '-v', 'error', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
}

export function durationOf(file: string): number {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const seconds = Number(out.trim());
  if (!Number.isFinite(seconds)) throw new Error(`ffprobe could not read the length of ${file}`);
  return seconds;
}

/** Joins files encoded alike, in order, by stream copy (no re-encode). */
export function joinFiles(files: readonly string[], output: string, workDir: string): void {
  const list = join(workDir, `.concat-${String(process.pid)}.txt`);
  writeFileSync(list, files.map((file) => `file '${file.replaceAll("'", "'\\''")}'`).join('\n'));
  try {
    ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', output]);
  } finally {
    rmSync(list, { force: true });
  }
}

/** Part numbers present in a run folder, from file names like part-3.markers.json. */
export function partNumbers(files: readonly string[], suffix: string): number[] {
  const numbers = new Set<number>();
  for (const file of files) {
    const match = /^part-(\d+)(.*)$/u.exec(file);
    if (match?.[2] === suffix) numbers.add(Number(match[1]));
  }
  return [...numbers].sort((a, b) => a - b);
}
