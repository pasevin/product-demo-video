import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromium, type Browser } from 'playwright';

import type { Beat, Mode } from './beat-sheet.js';
import { CHROMIUM_ARGS, FRAME, HEADLESS_ARGS, SCALE, VIEWPORT } from './config.js';
import { Director, type BeatIssue, type BeatMark, type Pace } from './director.js';
import { ffmpeg, joinFiles } from './media.js';
import { PanelLog } from './panel.js';
import type { Part } from './parts/types.js';
import { Screencast } from './screencast.js';
import { SecretGuard } from './secret.js';
import { overlayScript, PANEL_WIDTH_PX } from './stage/overlay.js';
import type { Timings } from './timings.js';
import { sleep } from './wait.js';

export interface RunOptions {
  readonly kind: 'shots' | 'record';
  readonly mode: Mode;
  readonly parts: readonly Part[];
  /** Parts to film or shoot; earlier parts run first at full speed, unfilmed, to reach their state. */
  readonly selected: readonly number[];
  readonly beats: readonly Beat[];
  readonly holds: ReadonlyMap<string, number>;
  readonly timings: Timings;
  readonly captions: boolean;
  readonly titleCards: boolean;
  readonly headless: boolean;
  readonly outDir: string;
}

export interface PartResult {
  readonly part: Part;
  readonly pace: Pace;
  readonly marks: readonly BeatMark[];
  readonly issues: readonly BeatIssue[];
  readonly failure: string | null;
}

const titleOf = (part: Part): string => `Part ${String(part.number)} · ${part.title}`;
const round = (seconds: number): number => Math.round(seconds * 100) / 100;

async function runPart(browser: Browser, part: Part, pace: Pace, options: RunOptions, guard: SecretGuard): Promise<PartResult> {
  const shotsDir = join(options.outDir, 'shots');
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE });
  const titleCard = options.titleCards && pace !== 'fast' ? titleOf(part) : null;
  await context.addInitScript({ content: overlayScript({ titleCard, panelWidth: PANEL_WIDTH_PX }) });
  const page = await context.newPage();
  const capture = pace === 'record' ? new Screencast(page, join(options.outDir, '.frames', `part-${String(part.number)}`)) : null;
  await capture?.start(FRAME);
  const prefix = `${String(part.number)}.`;
  const director = new Director({
    page,
    pace,
    timings: options.timings,
    beats: new Map(options.beats.filter((beat) => beat.id.startsWith(prefix)).map((beat) => [beat.id, beat])),
    holds: options.holds,
    captions: options.captions,
    shotsDir,
    guard,
    startedAt: capture?.startedAt ?? Date.now(),
  });

  let failure: string | null = null;
  try {
    await page.goto(part.url);
    await part.ready(page, options.timings.timeoutsSeconds.pageReady * 1000);
    await director.hidePointer();
    await director.park(VIEWPORT.width * 0.55, VIEWPORT.height * 0.6);
    if (titleCard !== null) {
      if (pace === 'shots') await page.screenshot({ path: join(shotsDir, `title-${String(part.number)}.png`) });
      else await sleep(options.timings.titleCardMs);
      await director.hideTitle();
    }
    await director.showPointer();
    const running = part.run({ director, page, timings: options.timings, panel: new PanelLog() });
    running.catch(() => undefined);
    await (capture === null ? running : Promise.race([running, capture.refused]));
  } catch (error) {
    failure = guard.mask(error instanceof Error ? error.message : String(error));
    await page.screenshot({ path: join(shotsDir, `failure-part-${String(part.number)}.png`) }).catch(() => undefined);
  }

  if (capture !== null) {
    try {
      const n = String(part.number);
      const stats = await capture.finish(join(options.outDir, `part-${n}.4k.mp4`), join(options.outDir, `part-${n}.mp4`));
      process.stdout.write(`  filmed ${String(stats.frames)} frames over ${stats.seconds.toFixed(1)} s; ${String(stats.motionFps)} fps while moving\n`);
    } catch (error) {
      failure ??= error instanceof Error ? error.message : String(error);
    }
  }
  await context.close();

  if (pace !== 'fast') {
    const markers = {
      part: part.number,
      title: part.title,
      note: 'Seconds from the first frame of the part video. `spoken` is where the beat holds and its line is said.',
      beats: director.marks.map((mark) => ({ id: mark.id, start: round(mark.start), spoken: mark.spoken === null ? null : round(mark.spoken), end: round(mark.end) })),
      fadeOut: director.fadeOut === null ? null : { start: round(director.fadeOut.start), seconds: director.fadeOut.seconds },
      failure,
    };
    const file = join(options.outDir, `part-${String(part.number)}.markers.json`);
    writeFileSync(file, guard.clean(`${JSON.stringify(markers, null, 2)}\n`, file));
  }
  return { part, pace, marks: director.marks, issues: director.issues, failure };
}

function shotsReport(results: readonly PartResult[], outDir: string): void {
  const lines = ['# Screenshot pass', '', 'Look at every shot. Fix what looks wrong in the product, then run again.', ''];
  for (const result of results.filter((entry) => entry.pace === 'shots')) {
    lines.push(`## ${titleOf(result.part)}`, '');
    if (result.failure !== null) lines.push(`**Stopped:** ${result.failure}`, '');
    for (const mark of result.marks) {
      lines.push(`- **${mark.id}** ${mark.screenshot === null ? '' : `[shot](shots/${mark.screenshot})`}`);
      for (const issue of result.issues.filter((entry) => entry.beat === mark.id)) lines.push(`  - ${issue.kind}: ${issue.text}`);
    }
    lines.push('');
  }
  writeFileSync(join(outDir, 'shots-report.md'), `${lines.join('\n')}\n`);
  const shots = join(outDir, 'shots');
  const count = results.reduce((sum, result) => sum + result.marks.filter((mark) => mark.screenshot !== null).length, 0);
  if (count > 0) {
    const columns = Math.min(4, count);
    const rows = Math.ceil(count / columns);
    ffmpeg(['-pattern_type', 'glob', '-i', join(shots, 'beat-*[0-9].png'), '-vf', `scale=960:-1,tile=${String(columns)}x${String(rows)}:padding=8:color=white`, '-frames:v', '1', join(outDir, 'contact-sheet.png')]);
  }
}

/** Runs the parts in order up to the last selected one; films or shoots the selected ones. */
export async function runParts(options: RunOptions): Promise<readonly PartResult[]> {
  mkdirSync(join(options.outDir, 'shots'), { recursive: true });
  const guard = new SecretGuard();
  const browser = await chromium.launch({ headless: options.headless, args: options.headless ? [...CHROMIUM_ARGS, ...HEADLESS_ARGS] : CHROMIUM_ARGS });
  const last = Math.max(...options.selected);
  const results: PartResult[] = [];
  try {
    for (const part of options.parts.filter((candidate) => candidate.number <= last)) {
      const pace: Pace = options.selected.includes(part.number) ? (options.kind === 'record' ? 'record' : 'shots') : 'fast';
      process.stdout.write(`${titleOf(part)} (${pace})\n`);
      const result = await runPart(browser, part, pace, options, guard);
      results.push(result);
      if (result.failure !== null) {
        process.stdout.write(`  stopped: ${result.failure}\n`);
        break;
      }
    }
  } finally {
    await browser.close();
    rmSync(join(options.outDir, '.frames'), { recursive: true, force: true });
  }
  if (options.kind === 'shots') shotsReport(results, options.outDir);
  const filmed = results.filter((result) => result.pace === 'record' && result.failure === null).map((result) => result.part.number);
  if (options.kind === 'record' && filmed.length > 0) {
    for (const [suffix, name] of [['.mp4', 'full.mp4'], ['.4k.mp4', 'full.4k.mp4']] as const) {
      const files = filmed.map((n) => join(options.outDir, `part-${String(n)}${suffix}`));
      if (files.every((file) => existsSync(file))) joinFiles(files, join(options.outDir, name), options.outDir);
    }
  }
  return results;
}
