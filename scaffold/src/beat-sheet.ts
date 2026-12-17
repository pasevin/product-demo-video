/**
 * Reads the beat sheet: one markdown table per part, one row per beat.
 * Columns are found by their header, so their order is free:
 *
 * | Beat | On screen | Voiceover | Caption | Hold (s) |
 *
 * Only "Beat" is required. An empty cell or "-" means none.
 */

export interface Beat {
  readonly id: string;
  readonly part: number;
  readonly onScreen: string | null;
  /** The spoken line (voiced mode, or for a person reading over a silent cut). */
  readonly voiceover: string | null;
  /** On-screen text, shown in silent mode with --captions. */
  readonly caption: string | null;
  /** A hold written in the sheet; it wins over any estimate. */
  readonly holdSeconds: number | null;
}

export type Mode = 'voiced' | 'silent';

/** Reading pace, used when a beat has no hold of its own and no clip. */
export const PACE = {
  /** A spoken line: 1.5 s plus 0.38 s a word (about 158 words a minute). */
  speechBaseSeconds: 1.5,
  speechSecondsPerWord: 0.38,
  /** A caption: 1 s plus a second per 15 characters, at least 2.5 s. */
  captionBaseSeconds: 1,
  captionCharsPerSecond: 15,
  captionMinSeconds: 2.5,
  /** A beat with no text at all. */
  emptySeconds: 2,
} as const;

const BEAT_ID = /^(\d+)\.(\d+)$/u;

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/u, '')
    .replace(/\|$/u, '')
    .split('|')
    .map((cell) => cell.trim());
}

function text(cell: string | undefined): string | null {
  if (cell === undefined) return null;
  const value = cell.replace(/^["“](.*)["”]$/u, '$1').trim();
  return value === '' || value === '-' ? null : value;
}

/** Parses every beat row of every table that has a "Beat" column. */
export function parseBeatSheet(source: string): Beat[] {
  const beats: Beat[] = [];
  const seen = new Set<string>();
  let columns: Map<string, number> | null = null;
  for (const [index, line] of source.split('\n').entries()) {
    if (!line.trim().startsWith('|')) {
      columns = null;
      continue;
    }
    const row = cells(line);
    if (columns === null) {
      const names = row.map((cell) => cell.toLowerCase());
      if (names.includes('beat')) columns = new Map(names.map((name, at) => [name, at]));
      continue;
    }
    const at = (name: string): string | undefined => {
      const position = columns?.get(name);
      return position === undefined ? undefined : row[position];
    };
    const id = at('beat') ?? '';
    const match = BEAT_ID.exec(id);
    if (match === null) continue;
    if (seen.has(id)) throw new Error(`beat sheet line ${String(index + 1)}: beat ${id} appears twice`);
    seen.add(id);
    const holdText = text(at('hold (s)') ?? at('hold'));
    const holdSeconds = holdText === null ? null : Number(holdText);
    if (holdSeconds !== null && (!Number.isFinite(holdSeconds) || holdSeconds < 0)) {
      throw new Error(`beat sheet line ${String(index + 1)}: hold "${holdText ?? ''}" is not a number of seconds`);
    }
    beats.push({
      id,
      part: Number(match[1]),
      onScreen: text(at('on screen')),
      voiceover: text(at('voiceover')),
      caption: text(at('caption')),
      holdSeconds,
    });
  }
  return beats;
}

const words = (line: string): number => line.split(/\s+/u).filter((word) => word !== '' && !/^\[.*\]$/u.test(word)).length;

export function speechSeconds(line: string): number {
  return round(PACE.speechBaseSeconds + PACE.speechSecondsPerWord * words(line));
}

export function captionSeconds(caption: string): number {
  return round(Math.max(PACE.captionMinSeconds, PACE.captionBaseSeconds + caption.length / PACE.captionCharsPerSecond));
}

/**
 * A beat's hold without a recorded clip. A hold in the sheet wins. Voiced:
 * long enough to say the line. Silent: long enough to read the caption, and
 * to say the line, so a person can record over the silent cut.
 */
export function estimateHold(beat: Beat, mode: Mode): number {
  if (beat.holdSeconds !== null) return beat.holdSeconds;
  const speech = beat.voiceover === null ? null : speechSeconds(beat.voiceover);
  const reading = beat.caption === null ? null : captionSeconds(beat.caption);
  if (mode === 'voiced') return speech ?? reading ?? PACE.emptySeconds;
  return Math.max(speech ?? 0, reading ?? 0) || PACE.emptySeconds;
}

/**
 * Every beat's hold in seconds. With clip durations (voiced), a beat with a
 * clip holds for the clip plus `breathSeconds`; the rest are estimated.
 */
export function holdsFor(input: {
  readonly beats: readonly Beat[];
  readonly mode: Mode;
  readonly durations?: Readonly<Record<string, number>>;
  readonly breathSeconds: number;
}): Map<string, number> {
  const holds = new Map<string, number>();
  const known = new Set(input.beats.map((beat) => beat.id));
  for (const beat of Object.keys(input.durations ?? {})) {
    if (!known.has(beat)) throw new Error(`durations.json names beat ${beat}, which the beat sheet does not have`);
  }
  for (const beat of input.beats) {
    const clip = input.durations?.[beat.id];
    holds.set(beat.id, clip === undefined ? estimateHold(beat, input.mode) : round(clip + input.breathSeconds));
  }
  return holds;
}

/** What a voice service would read wrongly: tags other than one [pause] or [short pause]. */
export function lineProblems(line: string): string[] {
  const tags = line.match(/\[[^\]]*\]/gu) ?? [];
  const problems = tags.filter((tag) => tag !== '[pause]' && tag !== '[short pause]').map((tag) => `tag ${tag} is not allowed`);
  if (tags.length > 1) problems.push(`${String(tags.length)} tags; at most one per line`);
  return problems;
}

/** Parses `{ "<beat>": seconds }`. */
export function parseDurations(json: string, where: string): Record<string, number> {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error(`${where}: expected { "<beat>": seconds }`);
  const durations: Record<string, number> = {};
  for (const [beat, seconds] of Object.entries(parsed)) {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
      throw new Error(`${where}: beat ${beat} needs a positive number of seconds`);
    }
    durations[beat] = seconds;
  }
  return durations;
}

function round(seconds: number): number {
  return Math.round(seconds * 100) / 100;
}
