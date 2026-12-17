/** A beat as the part's markers file has it. */
export interface Marker {
  readonly id: string;
  readonly start: number;
  readonly spoken: number | null;
  readonly end: number;
}

export interface PartMarkers {
  readonly part: number;
  readonly beats: readonly Marker[];
  readonly fadeOut: { readonly start: number; readonly seconds: number } | null;
}

export interface Placed {
  readonly beat: string;
  /** Seconds from the part's first frame. */
  readonly at: number;
  readonly seconds: number;
  /** Seconds left before the next beat starts (or the part ends). Negative is an overlap. */
  readonly spare: number;
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function isMarker(value: unknown): value is Marker {
  if (typeof value !== 'object' || value === null) return false;
  const spoken: unknown = Reflect.get(value, 'spoken');
  return typeof Reflect.get(value, 'id') === 'string' && isNumber(Reflect.get(value, 'start')) && isNumber(Reflect.get(value, 'end')) && (spoken === null || isNumber(spoken));
}

/** Parses part-N.markers.json as the recorder writes it. */
export function parseMarkers(json: string, where: string): PartMarkers {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null) throw new Error(`${where}: not an object`);
  const part: unknown = Reflect.get(parsed, 'part');
  const beats: unknown = Reflect.get(parsed, 'beats');
  const fadeOut: unknown = Reflect.get(parsed, 'fadeOut') ?? null;
  if (!isNumber(part)) throw new Error(`${where}: no part number`);
  if (!Array.isArray(beats) || !beats.every(isMarker)) throw new Error(`${where}: beats must be { id, start, spoken, end }`);
  let fade: PartMarkers['fadeOut'] = null;
  if (fadeOut !== null) {
    const start: unknown = typeof fadeOut === 'object' ? Reflect.get(fadeOut, 'start') : undefined;
    const seconds: unknown = typeof fadeOut === 'object' ? Reflect.get(fadeOut, 'seconds') : undefined;
    if (!isNumber(start) || !isNumber(seconds)) throw new Error(`${where}: fadeOut must be { start, seconds }`);
    fade = { start, seconds };
  }
  return { part, beats, fadeOut: fade };
}

/**
 * Where each clip goes in one part: at its beat's `spoken` time, once the
 * screen has settled, with the room it has before the next beat.
 */
export function place(markers: readonly Marker[], durations: Readonly<Record<string, number>>, partLength: number): Placed[] {
  const placed: Placed[] = [];
  markers.forEach((marker, index) => {
    const seconds = durations[marker.id];
    if (seconds === undefined) return;
    if (marker.spoken === null) throw new Error(`beat ${marker.id} has a clip but never held, so there is no time to say it`);
    const limit = markers[index + 1]?.start ?? partLength;
    placed.push({ beat: marker.id, at: marker.spoken, seconds, spare: Math.round((limit - (marker.spoken + seconds)) * 100) / 100 });
  });
  return placed;
}
