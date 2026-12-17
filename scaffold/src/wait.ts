import type { Locator, Page } from 'playwright';

export const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

export type Probe<T> = { readonly done: true; readonly value: T } | { readonly done: false; readonly seen: string };

/**
 * Asks `probe` every `intervalMs` until it answers done. At the deadline it
 * fails, naming what it waited for and the last thing it saw. Use this, not
 * fixed sleeps: the video waits on real state.
 */
export async function pollUntil<T>(input: {
  readonly what: string;
  readonly timeoutMs: number;
  readonly intervalMs?: number;
  readonly probe: () => Promise<Probe<T>>;
}): Promise<T> {
  const deadline = Date.now() + input.timeoutMs;
  let seen = 'nothing yet';
  for (;;) {
    const answer = await input.probe();
    if (answer.done) return answer.value;
    seen = answer.seen;
    if (Date.now() >= deadline) {
      throw new Error(`timed out after ${String(input.timeoutMs / 1000)} s waiting for ${input.what}; last seen: ${seen}`);
    }
    await sleep(input.intervalMs ?? 250);
  }
}

/** Waits until the element's text matches, and returns that text. */
export async function waitForText(input: { readonly target: Locator; readonly matches: RegExp; readonly timeoutMs: number }): Promise<string> {
  await input.target.waitFor({ state: 'visible', timeout: input.timeoutMs });
  return await pollUntil({
    what: `${input.target.toString()} to read ${String(input.matches)}`,
    timeoutMs: input.timeoutMs,
    probe: async () => {
      const text = ((await input.target.textContent()) ?? '').trim();
      return input.matches.test(text) ? { done: true, value: text } : { done: false, seen: `"${text}"` };
    },
  });
}

/** Waits until `count` elements match the locator. */
export async function waitForCount(input: { readonly target: Locator; readonly count: number; readonly timeoutMs: number }): Promise<void> {
  await pollUntil({
    what: `${String(input.count)} of ${input.target.toString()}`,
    timeoutMs: input.timeoutMs,
    probe: async () => {
      const count = await input.target.count();
      return count === input.count ? { done: true, value: undefined } : { done: false, seen: `${String(count)}` };
    },
  });
}

/**
 * Waits until nothing on the page is loading (skeletons, aria-busy) and no
 * finite animation or transition is running, so a click or a shot lands on
 * still content. Returns false if the page was still moving at the timeout.
 * Adjust the loading selector to your app.
 */
export async function waitForStill(page: Page, timeoutMs: number, loading = '[data-skeleton], [aria-busy="true"]'): Promise<boolean> {
  return await page.evaluate(
    async ({ timeoutMs, loading }) => {
      const deadline = performance.now() + timeoutMs;
      while (performance.now() < deadline) {
        const busy = document.querySelector(loading) !== null;
        const moving = document
          .getAnimations()
          .some((animation) => animation.playState === 'running' && Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)));
        if (!busy && !moving) return true;
        await new Promise((done) => setTimeout(done, 50));
      }
      return false;
    },
    { timeoutMs, loading },
  );
}
