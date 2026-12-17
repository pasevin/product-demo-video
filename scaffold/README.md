# Scaffold

A minimal TypeScript starting point for recording a product demo from the real app. Copy this folder into your project (or next to it), then replace the example part and the beat sheet with your own.

Needs Node 24, pnpm, ffmpeg and ffprobe on the PATH. Playwright's Chromium is installed once with `pnpm exec playwright install chromium`.

```bash
pnpm install
pnpm smoke                      # one 3840x2160 screenshot of the example page with the overlay
pnpm shots --mode silent        # no video: a screenshot per beat, shots-report.md, contact-sheet.png
pnpm record --mode silent --captions   # silent cut, captions on screen
pnpm voice beat-sheet.md <dir> --dry-run   # optional: what would be sent to the voice service
pnpm voice beat-sheet.md <dir>  # optional: one clip per spoken beat + durations.json
pnpm record --voice <dir>       # voiced: each beat holds for its clip + 0.4 s
pnpm mix <run folder> --audio <dir>        # voiced cut
pnpm mix <run folder> --track my-voice.wav # your own narration over the silent cut
pnpm frames <run folder>        # QA: start, middle and end frame of every beat
pnpm test && pnpm typecheck
```

`pnpm record --part 2` films part 2 only; part 1 runs first at full speed, unfilmed, to reach its end state. `--headed` shows the browser (keep it at full size). `--no-title-cards` leaves out the cards.

## Output

Every run writes to its own folder under `$DEMO_OUT` (default `~/demo-videos`), never into a repository:

| File | What |
| --- | --- |
| `part-N.4k.mp4`, `part-N.mp4` | Part N with its 2 s title card: 3840x2160 master and 1920x1080 copy (lanczos), H.264, 30 fps, CRF 16, yuv420p |
| `part-N.markers.json` | Each beat's start, `spoken` (where its hold and line begin) and end, in seconds from the part's first frame; the end card's fade |
| `full.mp4`, `full.4k.mp4` | The parts joined by stream copy: the silent masters |
| `part-N.voiced.mp4`, `full.voiced.mp4`, `full.4k.voiced.mp4` | After `pnpm mix --audio` |
| `full.narrated.mp4`, `full.4k.narrated.mp4` | After `pnpm mix --track` |
| `loudness.md` | Each line's level before and after, the room before the next beat, the full cut's level |
| `shots/`, `shots-report.md`, `contact-sheet.png` | `pnpm shots`: a shot per beat, and what the browser reported in each beat |
| `qa-frames/` | `pnpm frames` |

## Layout

```
beat-sheet.md        the beats; the recorder reads its tables (Beat, On screen, Voiceover, Caption, Hold (s))
timings.json         pointer, scroll, typing, title card, breath, end card, timeouts
voice.json           optional voice settings (model, format, stability...)
src/
  main.ts            CLI for shots and record
  runner.ts          opens Chromium at 1920x1080, device scale 2; films or shoots each part
  screencast.ts      Chrome screencast capture, then ffmpeg to constant 30 fps
  director.ts        a part's verbs: beat, hold, click, type, spotlight, showPanel, endCard
  stage/overlay.ts   plain DOM layer: pointer, click ripple, title card, focus ring + label, caption, side panel, end card
  wait.ts            pollUntil, waitForText, waitForCount, waitForStill: waits on real state
  beat-sheet.ts      parses the sheet; holds from clips or reading pace
  parts/             one file per part; example.ts runs against a public demo page
  voice.ts           optional ElevenLabs REST generator
  mix.ts             places clips, loudnorm -16 LUFS / TP -1.5, limiter, 1080p + 4K
  frames.ts, smoke.ts, panel.ts, secret.ts, ...
```

## Writing a part

A part opens a URL, waits until the page is ready, and runs its beats. Each beat does its action, waits until the screen shows the result, then holds:

```ts
await director.beat('2.3', async () => {
  await director.click(page.getByRole('button', { name: 'Save' }));
  await waitForText({ target: page.getByRole('status'), matches: /Saved/u, timeoutMs });
  await director.hold('2.3', { targets: [page.getByRole('status')], label: 'Saved' });
});
```

- Never a fixed sleep to wait for the app. Wait for a badge, a count, a status; each wait has a timeout that names what it last saw.
- `hold` is where the line is spoken or the caption read. The ring sits just outside its target and never covers it.
- `spotlight` points at a value that just changed and holds about 2 s on it.
- `showPanel` is for calls made outside the app's UI (an API call, a backend). Give it a title that says whose system it is. Pass JSON through `foldJson` with the fields the story needs; credentials through `maskedHeaders`. The panel narrows the page by its width; app elements with `position: fixed` may need their own CSS.
- Register the part in `src/parts/index.ts` and add its rows to the beat sheet (part 2: beats 2.1, 2.2, ...).

## Voice service

`pnpm voice` sends every voiceover line to ElevenLabs. Check with your company before you use it. A script about private or client work probably cannot go through it. The silent mode needs no voice service at all.

The key is read from the file named by `ELEVENLABS_API_KEY_FILE` (one line, `chmod 600`), sent only as the request header, and never printed or written. Error bodies are masked. The voice is `ELEVENLABS_VOICE_ID`. Each call is billed, so the generator skips clips that exist and never retries by itself; run `--dry-run` first to see the character count.
