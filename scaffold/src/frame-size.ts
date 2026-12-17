export interface FrameSize {
  readonly width: number;
  readonly height: number;
}

/** A JPEG's pixel size, read from its start-of-frame marker. */
export function jpegSize(bytes: Uint8Array): FrameSize {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('not a JPEG');
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) throw new Error(`no JPEG marker at byte ${String(at)}`);
    const marker = bytes[at + 1] ?? 0;
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    // SOF0 to SOF15, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = ((bytes[at + 5] ?? 0) << 8) | (bytes[at + 6] ?? 0);
      const width = ((bytes[at + 7] ?? 0) << 8) | (bytes[at + 8] ?? 0);
      return { width, height };
    }
    at += 2 + length;
  }
  throw new Error('no JPEG frame header');
}

/** Why a frame cannot be filmed, or null. A smaller frame would come out cut and stretched. */
export function frameSizeProblem(size: FrameSize, expected: FrameSize, atMs: number): string | null {
  if (size.width === expected.width && size.height === expected.height) return null;
  return (
    `frame at ${(atMs / 1000).toFixed(2)} s is ${String(size.width)}x${String(size.height)}, not ${String(expected.width)}x${String(expected.height)}. ` +
    'Headed, keep the browser window at full size; headless, keep --force-device-scale-factor.'
  );
}
