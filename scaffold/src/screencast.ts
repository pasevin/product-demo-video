import { execFile } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

import type { CDPSession, Page } from 'playwright';

import { ENCODE, FPS } from './config.js';
import { frameSizeProblem, jpegSize, type FrameSize } from './frame-size.js';

const run = promisify(execFile);

export interface CaptureStats {
  readonly frames: number;
  readonly seconds: number;
  /** Frames a second while the screen was changing; near 30 or more means none were dropped. */
  readonly motionFps: number;
}

interface Frame {
  readonly file: string;
  /** Milliseconds since the capture started. */
  readonly at: number;
}

/**
 * Films one page with Chrome's screencast (Playwright's own recorder gives
 * soft text). Each painted frame is written to disk with its time; nothing
 * is encoded while the page runs, so encoding never costs a frame. `finish`
 * rebuilds a constant 30 fps timeline (each frame held until the next) and
 * encodes a 3840x2160 master and a 1920x1080 copy.
 *
 * Every frame must be exactly the size asked for: the first that is not
 * rejects `refused`, and the part stops there.
 */
export class Screencast {
  readonly #page: Page;
  readonly #dir: string;
  readonly #frames: Frame[] = [];
  readonly #writes: Promise<void>[] = [];
  #session: CDPSession | null = null;
  #startedAt = 0;
  #clockOffset: number | null = null;
  #refusal: Error | null = null;
  #refuse: (error: Error) => void = () => undefined;
  readonly refused: Promise<never>;

  constructor(page: Page, framesDir: string) {
    this.#page = page;
    this.#dir = framesDir;
    this.refused = new Promise<never>((_, reject) => {
      this.#refuse = reject;
    });
    this.refused.catch(() => undefined);
  }

  /** The capture's first moment, in Date.now() time. Beat marks count from here. */
  get startedAt(): number {
    return this.#startedAt;
  }

  async start(size: FrameSize): Promise<void> {
    mkdirSync(this.#dir, { recursive: true });
    const session = await this.#page.context().newCDPSession(this.#page);
    this.#session = session;
    session.on('Page.screencastFrame', (event) => {
      void session.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => undefined);
      if (this.#refusal !== null) return;
      const now = Date.now();
      const stamp = event.metadata.timestamp;
      // Chrome stamps each frame when it was painted; map that onto this clock once.
      if (stamp !== undefined && this.#clockOffset === null) this.#clockOffset = now - stamp * 1000;
      const at = Math.max(0, (stamp === undefined || this.#clockOffset === null ? now : stamp * 1000 + this.#clockOffset) - this.#startedAt);
      const bytes = Buffer.from(event.data, 'base64');
      let problem: string | null;
      try {
        problem = frameSizeProblem(jpegSize(bytes), size, at);
      } catch (error) {
        problem = `unreadable frame at ${(at / 1000).toFixed(2)} s: ${error instanceof Error ? error.message : String(error)}`;
      }
      if (problem !== null) {
        this.#refusal = new Error(problem);
        this.#refuse(this.#refusal);
        return;
      }
      const file = join(this.#dir, `${String(this.#frames.length).padStart(6, '0')}.jpg`);
      this.#frames.push({ file, at });
      this.#writes.push(Promise.resolve().then(() => writeFileSync(file, bytes)));
    });
    this.#startedAt = Date.now();
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 100, maxWidth: size.width, maxHeight: size.height, everyNthFrame: 1 });
  }

  /** Stops, encodes the master and the copy, removes the frames. After a refusal it encodes nothing and throws. */
  async finish(master: string, copy: string): Promise<CaptureStats> {
    const stoppedAt = Date.now() - this.#startedAt;
    await this.#session?.send('Page.stopScreencast').catch(() => undefined);
    await this.#session?.detach().catch(() => undefined);
    await Promise.all(this.#writes);
    try {
      if (this.#refusal !== null) throw this.#refusal;
      if (this.#frames.length === 0) throw new Error('the screencast produced no frame');

      const lines: string[] = [];
      let motionMs = 0;
      let motionFrames = 0;
      this.#frames.forEach((frame, index) => {
        const next = this.#frames[index + 1]?.at ?? stoppedAt;
        const from = index === 0 ? 0 : frame.at;
        if (index > 0) {
          const gap = frame.at - (this.#frames[index - 1]?.at ?? 0);
          if (gap < 200) {
            motionMs += gap;
            motionFrames += 1;
          }
        }
        lines.push(`file '${frame.file}'`, `duration ${(Math.max(1, next - from) / 1000).toFixed(4)}`);
      });
      const last = this.#frames.at(-1);
      if (last !== undefined) lines.push(`file '${last.file}'`);
      const list = join(this.#dir, 'frames.txt');
      writeFileSync(list, `${lines.join('\n')}\n`);

      const input = ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-fps_mode', 'cfr', '-r', String(FPS)];
      await run('ffmpeg', [...input, '-vf', 'scale=3840:2160:flags=lanczos', ...ENCODE, master], { maxBuffer: 1 << 24 });
      await run('ffmpeg', ['-y', '-v', 'error', '-i', master, '-vf', 'scale=1920:1080:flags=lanczos', ...ENCODE, copy], { maxBuffer: 1 << 24 });
      const motionFps = motionMs === 0 ? 0 : Math.round((motionFrames / motionMs) * 10_000) / 10;
      return { frames: this.#frames.length, seconds: stoppedAt / 1000, motionFps };
    } finally {
      rmSync(this.#dir, { recursive: true, force: true });
    }
  }
}
