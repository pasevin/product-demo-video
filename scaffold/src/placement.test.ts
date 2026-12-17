import assert from 'node:assert/strict';
import { test } from 'node:test';

import { partNumbers } from './media.js';
import { parseMarkers, place } from './placement.js';

const MARKERS = [
  { id: '1.1', start: 2, spoken: 2.5, end: 6 },
  { id: '1.2', start: 6, spoken: 8, end: 12 },
  { id: '1.3', start: 12, spoken: null, end: 13 },
];

test('places each clip at its spoken time and reports the room left', () => {
  const placed = place(MARKERS, { '1.1': 3, '1.2': 4.5 }, 13);
  assert.deepEqual(placed, [
    { beat: '1.1', at: 2.5, seconds: 3, spare: 0.5 },
    { beat: '1.2', at: 8, seconds: 4.5, spare: -0.5 },
  ]);
});

test('a clip for a beat that never held is refused', () => {
  assert.throws(() => place(MARKERS, { '1.3': 1 }, 13), /never held/u);
});

test('markers are validated', () => {
  const ok = parseMarkers(JSON.stringify({ part: 1, beats: MARKERS, fadeOut: { start: 10, seconds: 1 } }), 'm');
  assert.equal(ok.beats.length, 3);
  assert.deepEqual(ok.fadeOut, { start: 10, seconds: 1 });
  assert.throws(() => parseMarkers(JSON.stringify({ part: 1, beats: [{ id: 1 }] }), 'm'), /beats must be/u);
});

test('part numbers come from file names', () => {
  assert.deepEqual(partNumbers(['part-2.mp4', 'part-10.mp4', 'part-1.mp4', 'part-1.4k.mp4', 'full.mp4'], '.mp4'), [1, 2, 10]);
});
