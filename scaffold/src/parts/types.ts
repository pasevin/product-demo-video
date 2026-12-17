import type { Page } from 'playwright';

import type { Director } from '../director.js';
import type { PanelLog } from '../panel.js';
import type { Timings } from '../timings.js';

export interface PartContext {
  readonly director: Director;
  readonly page: Page;
  readonly timings: Timings;
  readonly panel: PanelLog;
}

/**
 * One part of the video: its own recording, with a title card, so it can be
 * cut into a short clip and retaken alone. Its beats are rows of the beat
 * sheet whose ids start with its number (part 1: 1.1, 1.2, ...).
 */
export interface Part {
  readonly number: number;
  readonly title: string;
  /** Where the part's page opens. */
  readonly url: string;
  /** Waits until the page is ready to film (a heading, a "ready" badge), not a fixed sleep. */
  readonly ready: (page: Page, timeoutMs: number) => Promise<void>;
  readonly run: (context: PartContext) => Promise<void>;
}
