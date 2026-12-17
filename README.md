# product-demo-video

A small kit for making product demo videos recorded from the real app, in 4K, that you can record again whenever the product changes. A script drives the browser, a plain HTML overlay adds title cards, focus rings, captions and an end card, and ffmpeg encodes and mixes. Agents do the work; a person approves the words and the final cut.

It is tool-agnostic: `SKILL.md` works as a skill in Claude Code, Cursor or Codex, or as a file any agent reads. The roles work as Claude Code subagents or pasted into any other agent.

## Two modes, chosen per video

- **Voiced:** one generated voice clip per spoken beat. Each beat holds for its clip + 0.4 s, then the mixer places the clips and levels them to -16 LUFS.
- **Silent:** no audio generation. Each beat holds for the time in the beat sheet, or at reading pace from its caption and line. Captions can show on screen. Ship it silent, or record your own voice over it and let the mixer level it.

**Check with your company before using a voice service.** Every voiceover line is sent to it, so a script about private or client work probably cannot go through one. Silent mode needs no outside service.

## Quick start

Needs Node 24, pnpm, ffmpeg and Chrome or Chromium.

```bash
cp -r scaffold /path/to/your-product/demo-video
cd /path/to/your-product/demo-video
pnpm install
pnpm exec playwright install chromium      # once, if Playwright has no Chromium yet
pnpm smoke                                  # one 3840x2160 screenshot of the example page
pnpm shots --mode silent                    # a screenshot per beat of the example part
pnpm record --mode silent --captions        # the example as a silent cut with captions
```

Then replace `src/parts/example.ts` and `beat-sheet.md` with your product's parts and beats, and follow the pipeline in `SKILL.md`: fix the product, screenshot pass, words, claim check, (voice), record, mix, independent QA, deliver.

Outputs go to `$DEMO_OUT` (default `~/demo-videos`), one folder per run, never into a repository.

## Layout

```
SKILL.md         the playbook: pipeline, settings, words rules, claim check, QA
roles/           coordinator, recording engineer, voice generator, QA reviewer
templates/       beat sheet, claim check, QA report, brief
scaffold/        TypeScript starting point: recorder, overlay, waits, parts, voice generator, mixer
maestri/         optional: running the roles as a Maestri team
```

See `scaffold/README.md` for every command and output file.

## License

MIT
