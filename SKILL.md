---
name: product-demo-video
description: Make a product demo video recorded from the real app in 4K, re-recordable whenever the product changes. A script drives the browser, an overlay layer adds title cards, focus rings, captions and an end card, and ffmpeg encodes and mixes. Voiced (one generated clip per beat) or silent (holds at reading pace, optional captions). Use when asked to make, re-record, script, check or QA a product demo or walkthrough video.
---

# Product demo video

A demo video recorded from the real app, in 4K, that you can record again any time the product changes. Agents do the work; a person approves the words and the final cut.

Start from `scaffold/` (TypeScript, Playwright, ffmpeg). Use `templates/` for the beat sheet, the claim check, the QA report and briefs. To split the work between agents, use `roles/`.

## Pick a mode, per video

- **Voiced:** one generated voice clip per spoken beat. Each beat holds for its clip + 0.4 s. The mixer lays the clips at their beats.
- **Silent:** no audio generation. Each beat holds for the Hold in the beat sheet, or at reading pace: long enough to read its caption, and to say its line. Captions can show on screen (`--captions`). Ship it silent, or record your own voice over the silent cut (`pnpm mix --track`).

**Check with your company before using a voice service.** Every voiceover line is sent to it. A script about private or client work probably cannot go through one. When in doubt, use silent mode.

## Pipeline, in order

1. **Fix the product first.** Anything that looks wrong on camera gets fixed in the product, as a normal change with review. Never film a patch that changes what the product does.
2. **Screenshot pass** (`pnpm shots`) on a fresh environment: one 3840x2160 shot per beat, a contact sheet, and the browser errors and failed requests of each beat. Look at every shot. Fix and repeat until clean.
3. **Write the words** in the beat sheet (Voiceover, and Caption for silent). A person reviews them.
4. **Claim check** the words (below) before any audio is generated or any take is recorded.
5. **Voiced only: generate the voice.** Dry run first for the character count, then one clip per spoken beat, plus `durations.json`. Listen to every clip.
6. **Record** on a fresh environment: `pnpm record --voice <audio dir>` or `pnpm record --mode silent [--captions]`.
7. **Mix:** `pnpm mix <run> --audio <dir>` (voiced) or `pnpm mix <run> --track <file>` (your own narration). Silent masters (`full.mp4`, `full.4k.mp4`) come out of the recording.
8. **QA** by an agent or person that did not make the cut (below), until no must-fix is left.
9. **Deliver** 1080p and 4K, the QA report and the claim check. Outputs go to one folder per run outside any repository.

## Settings that work

**Picture**
- 1920x1080 viewport at device scale 2, so everything renders at 3840x2160.
- Film with Chrome's screencast, not Playwright's own recorder (it gave soft text at low bitrate).
- ffmpeg to a constant 30 fps, H.264 CRF 16, yuv420p. A 4K master per part and a 1080p copy (lanczos). Join parts by stream copy.
- Headless by default. Headed, keep the window at full size: the screencast sends what the window shows, and the recorder refuses frames of the wrong size.

**Parts and cards**
- Short parts, each its own recording with a 2 s title card, so the video cuts into short clips and a part can be re-recorded alone.
- End on a summary, then "Thank you for watching" on the last screen, then a 3 s end card (product name, team or company); picture and sound fade out together.

**Waits**
- Wait on real state, never on fixed sleeps: a badge, a status, a count, a value appearing. Every wait has a timeout that names what it waited for and what it last saw.
- When a line says a number changed, wait until the screen shows it, then hold about 2 s on it (a spotlight).
- Clicks and shots wait until the target stops moving and loading placeholders and fade-ins are done.
- Use hard cuts where a wait is trimmed. Crossfades leave ghosts.

**Overlay**
- Plain HTML and CSS injected into the page; the camera films it with the app. No video editor.
- A pointer that follows the real mouse, a ripple on each click.
- Focus rings: a calm outline with a short label, per beat, on what the line is about. Just outside the target, never covering it.
- Captions (silent mode): one short line, low in the frame, at most about 60 characters.
- Calls made outside the app (an API, a backend) go in a separate dark side panel, titled to say whose system it is, so they do not read as the app's UI. Show JSON (request and answer, colour, key fields first, the rest folded into "…"). Collapse earlier calls to one line. Mask credentials (`Bearer ••••`). One plain caption per call. Big numbers for the figures that matter.

**Sound (voiced)**
- Each spoken beat holds for its clip + 0.4 s. Place each clip at its beat's spoken time, once the screen has settled. No clip may run into the next beat; the mixer reports the room each one has.
- One level for every line: each clip normalised to -16 LUFS, true peak -1.5 dBTP, then a gentle limiter. Every line within 1 LU of the others.

**Voice (voiced)**
- Call the voice service's REST API directly. Agent integrations may hide settings.
- Start around stability 15 to 50%, then test by ear. A professional clone of the presenter's own voice sounds best.
- No style, emotion or accent tags: they shift the accent and long tags make some models repeat their opening. Only `[pause]` or `[short pause]`, at most one per line. No breath tags.
- Spell out what the model mispronounces, and check new acronyms by ear.
- Every call costs money: price before generating, and never re-run a call to retry. Check each clip's length; double length usually means it repeated itself.
- The API key lives in a local file (mode 600) that only the generator reads. Never in chat, notes, commits or logs. Rotate a key that leaks.

**Silent holds**
- A Hold in the beat sheet wins. Otherwise: a caption needs 1 s plus a second per 15 characters (at least 2.5 s); a line needs 1.5 s plus 0.38 s a word. Silent mode takes the longer of the two, so a person can read over it.

## Words

- **Value first, not input by input.** Do not read out trivial fields. One idea per beat, plain spoken English: an engineer presenting, not marketing.
- **Lead with what is impressive and true:** real integrations, real requests, real results on screen, controls that are enforced, the audit trail.
- **Nothing defensive** ("this is not a mock"). **No temporary gaps** ("coming later"): word it so it is true without the caveat.
- **Every demo shortcut gets its production story.** If the demo uses one admin key, seeded users or a local environment, say once how it works in production. Never present a shortcut as a feature.
- **Say only what the product does.** If unsure, check the code.
- **End properly:** a summary, what is next, "Thank you for watching", then the end card.

## Claim check

For every claim in every line, confirm it is **true in the code** (file or route) and **visible on screen while it is said** (frame time). Fix the script (waits, order, focus) or the wording. Narration with nothing on screen is allowed only when it is true and said as context. Keep the table as `claim-check.md` (`templates/claim-check.md`).

## QA

- **Transcript** of the final mix with word timestamps (a local speech-to-text tool), compared word for word with the beat sheet: missing or repeated lines, tags read aloud, mispronunciations.
- **Levels:** loudness per line and overall (`loudness.md`), clipping, dropouts, the end fade.
- **Sync:** every line starts after its screen settles and ends before the next beat; every number is said while it is on screen.
- **Frames** (`pnpm frames`): start, middle and end of every beat. Pointer on the right thing, numbers match what is said, nothing loading, clean cards, no secrets.
- **Silent cuts:** every caption readable for its whole hold, no caption covering what it describes.
- QA sends must-fix items straight to whoever owns them and re-checks until clean. Report in `qa-report.md` (`templates/qa-report.md`).

## Before each new video

Re-check what the product can show now; it changes between videos:
- Features that were missing, behind a flag, or only reachable by API last time.
- Refresh intervals the script has to wait for.
- Day boundaries: if the app counts by day, a take must not cross midnight in either timezone it uses. Never move the app's clock to make a shot work.
- Links that work locally (explorers, docs, external pages) versus only in production.

## Running it with agents

- One agent per role: coordinator, recording engineer, voice generator (voiced only), QA reviewer. See `roles/`.
- **Briefs are files** (`templates/brief.md`): one per task, with the rules and the exact output paths, so a fresh agent picks up from the file, not from chat history.
- **Roles hand off directly** ("audio ready", "cut ready", "QA must-fix"). If every hand-off goes through the coordinator, it stalls.
- The coordinator routes decisions to the person: the words, the final cut, anything that changes the product.

## File names

| File | Who writes it | Where |
| --- | --- | --- |
| `beat-sheet.md` | recording engineer | with the scaffold, in the repo |
| `claim-check.md` | recording engineer | run folder |
| `briefs/<role>-<task>.md` | coordinator | work folder |
| `<beat>.mp3` or `.wav`, `durations.json`, `voice-report.md` | voice generator | audio folder |
| `part-N.mp4`, `part-N.4k.mp4`, `part-N.markers.json`, `full.mp4`, `full.4k.mp4` | recording engineer (`pnpm record`) | run folder |
| `full.voiced.mp4`, `full.4k.voiced.mp4`, `loudness.md` | recording engineer (`pnpm mix`) | run folder |
| `qa-report.md`, `qa-frames/` | QA reviewer | run folder |

The run folder is `$DEMO_OUT/<date>_<time>_<mode>/` (default `~/demo-videos`); the audio folder is `$DEMO_OUT/<date>_audio/`, made before the recording. Neither goes inside a repository.
