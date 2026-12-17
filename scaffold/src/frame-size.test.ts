import assert from 'node:assert/strict';
import { test } from 'node:test';

import { frameSizeProblem, jpegSize } from './frame-size.js';

/** The start of a JPEG: SOI, an APP0 segment, then SOF0 with the size. */
function jpegHeader(width: number, height: number): Uint8Array {
  const app0 = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 0, 0, 0, 0, 0, 0];
  return Uint8Array.from([0xff, 0xd8, ...app0, ...sof0]);
}

test('reads the size after other segments', () => {
  assert.deepEqual(jpegSize(jpegHeader(3840, 2160)), { width: 3840, height: 2160 });
});

test('refuses what is not a JPEG', () => {
  assert.throws(() => jpegSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), /not a JPEG/u);
});

test('a frame of the wrong size is named', () => {
  const expected = { width: 3840, height: 2160 };
  assert.equal(frameSizeProblem(expected, expected, 0), null);
  assert.match(frameSizeProblem({ width: 1920, height: 1080 }, expected, 1500) ?? '', /1\.50 s is 1920x1080/u);
});
