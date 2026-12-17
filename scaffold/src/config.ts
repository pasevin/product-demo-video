import { homedir } from 'node:os';
import { join } from 'node:path';

/** The CSS viewport. Rendered at twice its pixels, so frames and screenshots are 3840x2160. */
export const VIEWPORT = { width: 1920, height: 1080 } as const;
export const SCALE = 2;
export const FRAME = { width: VIEWPORT.width * SCALE, height: VIEWPORT.height * SCALE } as const;

export const FPS = 30;
/** H.264 settings for every encode, so parts join by stream copy. */
export const ENCODE = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];

/** Every voice line is brought to this level. */
export const LOUDNESS = { integrated: -16, truePeak: -1.5, range: 11 } as const;
export const SAMPLE_RATE = 48_000;

/** Keep the page painting and polling while another window covers the browser. */
export const CHROMIUM_ARGS = [
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling',
  `--window-size=${String(VIEWPORT.width)},${String(VIEWPORT.height)}`,
];
/** Headless, the screencast sends CSS pixels unless the browser itself renders at the device scale. */
export const HEADLESS_ARGS = [`--force-device-scale-factor=${String(SCALE)}`];

/** Outputs never go into a repository: $DEMO_OUT, or ~/demo-videos. */
export function outputRoot(): string {
  return process.env['DEMO_OUT'] ?? join(homedir(), 'demo-videos');
}

/** `<root>/<YYYY-MM-DD>_<HHMM>_<mode>` */
export function runFolder(mode: string, now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const date = `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return join(outputRoot(), `${date}_${pad(now.getHours())}${pad(now.getMinutes())}_${mode}`);
}
