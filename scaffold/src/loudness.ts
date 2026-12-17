import { spawnSync } from 'node:child_process';

import { LOUDNESS, SAMPLE_RATE } from './config.js';
import { ffmpeg } from './media.js';

/** A gentle limiter over the mixed track: it only catches peaks over the true-peak target. */
export const TRACK_LIMITER = `alimiter=limit=${String(10 ** (LOUDNESS.truePeak / 20))}:attack=5:release=80:level=false`;

const TARGET = `I=${String(LOUDNESS.integrated)}:TP=${String(LOUDNESS.truePeak)}:LRA=${String(LOUDNESS.range)}`;

export interface Loudness {
  readonly integrated: number;
  readonly truePeak: number;
  readonly range: number;
  readonly threshold: number;
  readonly offset: number;
}

/** ffmpeg's loudnorm analysis of a file. */
export function measure(input: string): Loudness {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', input, '-af', `loudnorm=${TARGET}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`loudness analysis of ${input} failed: ${result.stderr.slice(-400)}`);
  const json = /\{[^{}]*"input_i"[^{}]*\}/u.exec(result.stderr)?.[0];
  if (json === undefined) throw new Error(`no loudness figures for ${input}`);
  const parsed: unknown = JSON.parse(json);
  const number = (key: string): number => {
    const value: unknown = typeof parsed === 'object' && parsed !== null ? Reflect.get(parsed, key) : undefined;
    const n = Number(value);
    if (!Number.isFinite(n)) throw new Error(`loudness analysis of ${input}: ${key} is ${String(value)}`);
    return n;
  };
  return { integrated: number('input_i'), truePeak: number('input_tp'), range: number('input_lra'), threshold: number('input_thresh'), offset: number('target_offset') };
}

/**
 * Writes `input` normalised to -16 LUFS, true peak -1.5 dBTP, in two passes
 * (measure, then apply linearly), as 48 kHz mono PCM. Returns the level before and after.
 */
export function normalise(input: string, output: string, channels = 1): { readonly before: Loudness; readonly after: Loudness } {
  const before = measure(input);
  const measured = `measured_I=${String(before.integrated)}:measured_TP=${String(before.truePeak)}:measured_LRA=${String(before.range)}:measured_thresh=${String(before.threshold)}:offset=${String(before.offset)}:linear=true`;
  ffmpeg(['-i', input, '-af', `loudnorm=${TARGET}:${measured},aresample=${String(SAMPLE_RATE)}`, '-ar', String(SAMPLE_RATE), '-ac', String(channels), '-c:a', 'pcm_s16le', output]);
  return { before, after: measure(output) };
}
