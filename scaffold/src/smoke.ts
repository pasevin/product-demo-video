import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright';

import { CHROMIUM_ARGS, HEADLESS_ARGS, outputRoot, SCALE, VIEWPORT } from './config.js';
import { examplePart } from './parts/example.js';
import { jpegSize } from './frame-size.js';
import { overlayScript, PANEL_WIDTH_PX } from './stage/overlay.js';

/**
 * Checks the setup without filming: opens the example page headless at
 * 1920x1080, device scale 2, with the overlay, puts a focus ring and a
 * caption on it, and writes one 3840x2160 screenshot.
 */
const out = join(outputRoot(), 'smoke');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: [...CHROMIUM_ARGS, ...HEADLESS_ARGS] });
try {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE });
  await context.addInitScript({ content: overlayScript({ titleCard: null, panelWidth: PANEL_WIDTH_PX }) });
  const page = await context.newPage();
  await page.goto(examplePart.url);
  await examplePart.ready(page, 30_000);
  const target = page.getByPlaceholder('What needs to be done?');
  await target.evaluate((node) => node.setAttribute('data-stage-focus', 'smoke'));
  await page.evaluate(async () => {
    await window.__stage.showFocus(['smoke'], 'New task', 0);
    await window.__stage.showCaption('Smoke test: overlay and focus ring', 0);
  });
  const file = join(out, 'smoke.jpg');
  const bytes = await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
  const size = jpegSize(bytes);
  process.stdout.write(`wrote ${file} (${String(size.width)}x${String(size.height)})\n`);
  if (size.width !== VIEWPORT.width * SCALE) process.exitCode = 1;
} finally {
  await browser.close();
}
