import { join } from 'node:path';

import type { Locator, Page } from 'playwright';

import type { Beat } from './beat-sheet.js';
import type { SecretGuard } from './secret.js';
import type { PanelModel, StageApi } from './stage/overlay.js';
import type { Timings } from './timings.js';
import { sleep, waitForStill } from './wait.js';

/**
 * How a part runs. `record`: full pacing, filmed. `shots`: no holds, one
 * screenshot per beat. `fast`: no holds, nothing kept (parts before a retake).
 */
export type Pace = 'record' | 'shots' | 'fast';

export interface BeatMark {
  readonly id: string;
  /** Seconds from the part's first frame. */
  readonly start: number;
  /** Where the beat's hold, and its spoken line, begins: after its action. Null if it never held. */
  readonly spoken: number | null;
  readonly end: number;
  readonly screenshot: string | null;
}

export interface BeatIssue {
  readonly beat: string;
  readonly kind: 'console-error' | 'request-failed' | 'http-error' | 'note';
  readonly text: string;
}

/** What a hold points at: one or more elements and a short label. */
export interface Focus {
  readonly targets: readonly Locator[];
  readonly label: string | null;
}

declare global {
  interface Window {
    __stage: StageApi;
  }
}

/**
 * Runs one part's beats on one page: paces them, moves the pointer, shows
 * focus rings and captions, and keeps beat marks and everything the browser
 * complained about in each beat.
 */
export class Director {
  readonly page: Page;
  readonly pace: Pace;
  readonly marks: BeatMark[] = [];
  readonly issues: BeatIssue[] = [];
  /** Where picture and sound fade out, when the part ends on the end card. */
  fadeOut: { readonly start: number; readonly seconds: number } | null = null;
  readonly #timings: Timings;
  readonly #beats: ReadonlyMap<string, Beat>;
  readonly #holds: ReadonlyMap<string, number>;
  readonly #captions: boolean;
  readonly #shotsDir: string;
  readonly #guard: SecretGuard;
  readonly #t0: number;
  #beat = 'start';
  #spoken: number | null = null;
  #mouse = { x: 1056, y: 648 };
  #marks = 0;

  constructor(input: {
    readonly page: Page;
    readonly pace: Pace;
    readonly timings: Timings;
    readonly beats: ReadonlyMap<string, Beat>;
    readonly holds: ReadonlyMap<string, number>;
    readonly captions: boolean;
    readonly shotsDir: string;
    readonly guard: SecretGuard;
    readonly startedAt: number;
  }) {
    this.page = input.page;
    this.pace = input.pace;
    this.#timings = input.timings;
    this.#beats = input.beats;
    this.#holds = input.holds;
    this.#captions = input.captions;
    this.#shotsDir = input.shotsDir;
    this.#guard = input.guard;
    this.#t0 = input.startedAt;
    this.#listen();
  }

  #listen(): void {
    this.page.on('console', (message) => {
      if (message.type() === 'error') this.issues.push({ beat: this.#beat, kind: 'console-error', text: message.text() });
    });
    this.page.on('pageerror', (error) => this.issues.push({ beat: this.#beat, kind: 'console-error', text: `uncaught: ${error.message}` }));
    this.page.on('requestfailed', (request) => {
      const failure = request.failure()?.errorText ?? 'failed';
      if (!failure.includes('ERR_ABORTED')) this.issues.push({ beat: this.#beat, kind: 'request-failed', text: `${request.method()} ${request.url()} ${failure}` });
    });
    this.page.on('response', (response) => {
      if (response.status() >= 400) this.issues.push({ beat: this.#beat, kind: 'http-error', text: `${String(response.status())} ${response.url()}` });
    });
  }

  get elapsed(): number {
    return (Date.now() - this.#t0) / 1000;
  }

  note(text: string): void {
    this.issues.push({ beat: this.#beat, kind: 'note', text });
  }

  /** One beat: its action (which should end in `hold`), then in shots a settle and a screenshot. */
  async beat(id: string, action: () => Promise<void>): Promise<void> {
    if (!this.#beats.has(id)) throw new Error(`beat ${id} is not in the beat sheet`);
    this.#beat = id;
    this.#spoken = null;
    const start = this.elapsed;
    await action();
    let screenshot: string | null = null;
    if (this.pace === 'shots') {
      await sleep(this.#timings.shots.settleMs);
      if (!(await waitForStill(this.page, this.#timings.shots.stillTimeoutMs))) this.note('the screen was still loading or moving when shot');
      screenshot = `beat-${id}.png`;
      await this.page.screenshot({ path: join(this.#shotsDir, screenshot) });
      await this.#hideFocus();
      await this.#hideCaption();
    }
    this.marks.push({ id, start, spoken: this.#spoken, end: this.elapsed, screenshot });
  }

  /**
   * The beat's hold: where its line is spoken (voiced) or its caption read
   * (silent). Shows the focus and caption, waits the hold, then clears them.
   */
  async hold(id: string, focus?: Focus): Promise<void> {
    this.#spoken ??= this.elapsed;
    const caption = this.#captions ? (this.#beats.get(id)?.caption ?? null) : null;
    if (focus !== undefined) await this.#showFocus(focus, id);
    if (caption !== null && this.pace !== 'fast') await this.page.evaluate((args) => window.__stage.showCaption(args.caption, args.fadeMs), { caption, fadeMs: this.#timings.focus.fadeMs });
    if (this.pace === 'record') {
      const seconds = this.#holds.get(id);
      if (seconds === undefined) throw new Error(`no hold for beat ${id}`);
      await sleep(seconds * 1000);
      await this.#hideFocus();
      await this.#hideCaption();
    }
  }

  /** The hold and a real state together: the beat ends when both are done. */
  async holdWhile<T>(id: string, state: Promise<T>, focus?: Focus): Promise<T> {
    const [value] = await Promise.all([state, this.hold(id, focus)]);
    return value;
  }

  /** After a state lands (a count changing): a breath before the next move. */
  async landed(): Promise<void> {
    if (this.pace === 'record') await sleep(this.#timings.landedHoldMs);
  }

  /** Points at a value that just changed and holds on it, so the change is seen. */
  async spotlight(focus: Focus): Promise<void> {
    await this.#showFocus(focus, `${this.#beat}-spot`);
    if (this.pace === 'record') {
      await sleep(this.#timings.focus.spotlightMs);
      await this.#hideFocus();
    }
  }

  async reveal(target: Locator): Promise<void> {
    await target.waitFor({ state: 'visible', timeout: this.#timings.timeoutsSeconds.pageReady * 1000 });
    const duration = this.pace === 'record' ? this.#timings.scroll.revealMs : 0;
    await target.evaluate((element, args) => window.__stage.scrollIntoView(element, args.duration, args.landAt), { duration, landAt: this.#timings.scroll.landAt });
  }

  /** Reveal, wait until the target stops moving, travel, click, pause. */
  async click(target: Locator): Promise<void> {
    await this.reveal(target);
    await target.click({ trial: true });
    await waitForStill(this.page, this.#timings.shots.stillTimeoutMs);
    const box = await target.boundingBox();
    if (box === null) throw new Error(`nothing to click: ${target.toString()}`);
    await this.#moveTo(box.x + box.width / 2, box.y + box.height / 2);
    await target.click({ position: { x: box.width / 2, y: box.height / 2 } });
    if (this.pace === 'record') await sleep(this.#timings.pointer.afterClickMs);
  }

  /** Clicks, then types at a human pace when filmed; at once otherwise. */
  async type(target: Locator, text: string): Promise<void> {
    await this.click(target);
    await target.pressSequentially(text, { delay: this.pace === 'record' ? this.#timings.typingMsPerChar : 0 });
  }

  async park(x: number, y: number): Promise<void> {
    await this.page.mouse.move(x, y);
    this.#mouse = { x, y };
  }

  async hidePointer(): Promise<void> {
    await this.page.evaluate(() => window.__stage.hidePointer());
  }

  async showPointer(): Promise<void> {
    await this.page.evaluate(() => window.__stage.showPointer());
  }

  async hideTitle(): Promise<void> {
    await this.page.evaluate(() => window.__stage.hideTitle(300));
  }

  /** The dark side panel, for calls made outside the app. The model is checked for credentials first. */
  async showPanel(model: PanelModel): Promise<void> {
    this.#guard.clean(JSON.stringify(model), 'the side panel');
    const slideMs = this.pace === 'record' ? this.#timings.panelSlideMs : 0;
    await this.page.evaluate((args) => window.__stage.showPanel(args.model, args.slideMs), { model, slideMs });
  }

  async hidePanel(): Promise<void> {
    const slideMs = this.pace === 'record' ? this.#timings.panelSlideMs : 0;
    await this.page.evaluate((ms) => window.__stage.hidePanel(ms), slideMs);
  }

  /** A breath after the last line, the card, then picture (and in the mix, sound) fade out together. */
  async endCard(title: string, subtitle: string): Promise<void> {
    if (this.pace === 'fast') return;
    const { afterLineMs, showMs, fadeMs } = this.#timings.endCard;
    if (this.pace === 'shots') {
      await this.page.evaluate((args) => window.__stage.endCard(args.title, args.subtitle, 0, 0), { title, subtitle });
      await this.page.screenshot({ path: join(this.#shotsDir, `beat-${this.#beat}-end.png`) });
      return;
    }
    await sleep(afterLineMs);
    // The card takes 600 ms to fade in.
    this.fadeOut = { start: this.elapsed + 0.6 + showMs / 1000, seconds: fadeMs / 1000 };
    await this.page.evaluate((args) => window.__stage.endCard(args.title, args.subtitle, args.showMs, args.fadeMs), { title, subtitle, showMs, fadeMs });
  }

  async #moveTo(x: number, y: number): Promise<void> {
    if (this.pace !== 'record') {
      await this.page.mouse.move(x, y);
    } else {
      const { moveMs, settleMs } = this.#timings.pointer;
      const from = this.#mouse;
      const steps = Math.max(1, Math.round(moveMs / 16));
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
        await this.page.mouse.move(from.x + (x - from.x) * eased, from.y + (y - from.y) * eased);
        await sleep(moveMs / steps);
      }
      await sleep(settleMs);
    }
    this.#mouse = { x, y };
  }

  async #showFocus(focus: Focus, key: string): Promise<void> {
    if (this.pace === 'fast') return;
    const marks: string[] = [];
    for (const target of focus.targets) {
      const mark = `${key.replace(/\W/gu, '-')}-${String((this.#marks += 1))}`;
      try {
        await target.waitFor({ state: 'visible', timeout: 2000 });
        await target.evaluate((node, value) => node.setAttribute('data-stage-focus', value), mark);
        marks.push(mark);
      } catch {
        this.note(`focus: nothing to point at for ${target.toString()}`);
      }
    }
    if (marks.length === 0) return;
    await this.page.evaluate((args) => window.__stage.showFocus(args.marks, args.label, args.fadeMs), { marks, label: focus.label, fadeMs: this.#timings.focus.fadeMs });
  }

  async #hideFocus(): Promise<void> {
    if (this.pace === 'fast') return;
    await this.page.evaluate((ms) => window.__stage.hideFocus(ms), this.#timings.focus.fadeMs);
  }

  async #hideCaption(): Promise<void> {
    if (this.pace === 'fast') return;
    await this.page.evaluate((ms) => window.__stage.hideCaption(ms), this.#timings.focus.fadeMs);
  }
}
