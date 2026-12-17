import { readFileSync } from 'node:fs';

export interface Timings {
  readonly pointer: { readonly moveMs: number; readonly settleMs: number; readonly afterClickMs: number };
  readonly scroll: { readonly revealMs: number; readonly landAt: number };
  readonly typingMsPerChar: number;
  /** After a state lands (a count changing), a hold before the next move. */
  readonly landedHoldMs: number;
  readonly titleCardMs: number;
  /** Voiced: the pause after each clip before the next beat. */
  readonly voiceBreathMs: number;
  readonly panelSlideMs: number;
  readonly focus: { readonly fadeMs: number; readonly spotlightMs: number };
  readonly endCard: { readonly afterLineMs: number; readonly showMs: number; readonly fadeMs: number };
  readonly shots: { readonly settleMs: number; readonly stillTimeoutMs: number };
  readonly timeoutsSeconds: { readonly pageReady: number; readonly state: number };
}

type Shape = { readonly [key: string]: 'number' | Shape };

const SHAPE = {
  pointer: { moveMs: 'number', settleMs: 'number', afterClickMs: 'number' },
  scroll: { revealMs: 'number', landAt: 'number' },
  typingMsPerChar: 'number',
  landedHoldMs: 'number',
  titleCardMs: 'number',
  voiceBreathMs: 'number',
  panelSlideMs: 'number',
  focus: { fadeMs: 'number', spotlightMs: 'number' },
  endCard: { afterLineMs: 'number', showMs: 'number', fadeMs: 'number' },
  shots: { settleMs: 'number', stillTimeoutMs: 'number' },
  timeoutsSeconds: { pageReady: 'number', state: 'number' },
} as const satisfies Shape;

function check(value: unknown, shape: Shape, path: string): string[] {
  if (typeof value !== 'object' || value === null) return [`${path || 'file'} must be an object`];
  const problems: string[] = [];
  for (const [key, expected] of Object.entries(shape)) {
    const entry: unknown = Reflect.get(value, key);
    const where = path === '' ? key : `${path}.${key}`;
    if (expected === 'number') {
      if (typeof entry !== 'number' || !Number.isFinite(entry) || entry < 0) problems.push(`${where} must be a number, 0 or more`);
    } else {
      problems.push(...check(entry, expected, where));
    }
  }
  return problems;
}

function isTimings(value: unknown): value is Timings {
  return check(value, SHAPE, '').length === 0;
}

/** Reads timings.json; a missing or negative number stops the run before the browser opens. */
export function loadTimings(file: string): Timings {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!isTimings(parsed)) throw new Error(`${file}: ${check(parsed, SHAPE, '').join('; ')}`);
  return parsed;
}
