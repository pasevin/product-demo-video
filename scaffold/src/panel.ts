import { MASK } from './secret.js';
import type { PanelCall } from './stage/overlay.js';

/** What stands for the fields left out of a folded object. */
export const FOLDED = '…';

/**
 * JSON for the side panel: the `keep` fields first, in that order, and the
 * rest folded into one "…" line, so nothing is cut off mid-object. Nested
 * objects fold the same way. Arrays keep their first `maxItems` items.
 */
export function foldJson(value: unknown, keep: readonly string[], maxItems = 3): string {
  return JSON.stringify(fold(value, keep, maxItems), null, 2).replace(new RegExp(`"${FOLDED}": "${FOLDED}"`, 'gu'), FOLDED);
}

function fold(value: unknown, keep: readonly string[], maxItems: number): unknown {
  if (Array.isArray(value)) {
    const items = value.slice(0, maxItems).map((item) => fold(item, keep, maxItems));
    return value.length > maxItems ? [...items, FOLDED] : items;
  }
  if (typeof value !== 'object' || value === null) return value;
  const out: Record<string, unknown> = {};
  const entries = Object.entries(value);
  for (const key of keep) {
    const entry = entries.find(([name]) => name === key);
    if (entry !== undefined) out[key] = fold(entry[1], keep, maxItems);
  }
  if (entries.some(([name]) => !keep.includes(name))) out[FOLDED] = FOLDED;
  return out;
}

/** Header lines for the panel, with every authorization value masked. */
export function maskedHeaders(headers: Readonly<Record<string, string>>): string[] {
  return Object.entries(headers).map(([name, value]) => {
    if (/^(proxy-)?authorization$/iu.test(name)) {
      const [scheme, rest] = value.split(' ');
      return rest === undefined ? `${name}: ${MASK}` : `${name}: ${scheme ?? ''} ${MASK}`;
    }
    if (/key|token|secret|cookie/iu.test(name)) return `${name}: ${MASK}`;
    return `${name}: ${value}`;
  });
}

/**
 * The calls the panel shows, newest last. Older calls fold to one line in
 * the overlay; past `limit` they drop off the top.
 */
export class PanelLog {
  readonly #calls: PanelCall[] = [];
  readonly #limit: number;

  constructor(limit = 6) {
    this.#limit = limit;
  }

  add(call: PanelCall): readonly PanelCall[] {
    this.#calls.push(call);
    if (this.#calls.length > this.#limit) this.#calls.shift();
    return [...this.#calls];
  }

  get calls(): readonly PanelCall[] {
    return [...this.#calls];
  }
}
