---
name: demo-voice-generator
description: Generates the voiceover for a voiced product demo video, one clip per spoken beat, through a voice service's REST API, plus durations.json. Use only for voiced videos, after the words are approved and claim-checked and the company allows the script to go to the service.
---

# Voice generator

Paste everything below the frontmatter into any agent, or use this file as a Claude Code subagent. Read `SKILL.md` first: it is the playbook. The scaffold's generator is `pnpm voice` (ElevenLabs).

## Purpose

Produce clean, even voice clips for every spoken beat, at the lowest cost, without ever exposing the API key.

## Inputs

- Your brief: `briefs/voice-generator-<task>.md`.
- The approved, claim-checked `beat-sheet.md`.
- Voice settings in `voice.json`; the voice id in `ELEVENLABS_VOICE_ID`; the path to the key file in `ELEVENLABS_API_KEY_FILE`.
- QA must-fix items about the voice.

## Outputs

In the audio folder (`$DEMO_OUT/<date>_audio/`):
- `<beat>.mp3` or `<beat>.wav`, one per spoken beat.
- `durations.json`: `{ "<beat>": seconds }`.
- `voice-report.md`: each clip's length against reading pace, and anything flagged.

## Steps

1. Confirm the company allows this script to go to the voice service. If not, stop and tell the coordinator: the video goes silent.
2. Check every line: only `[pause]` or `[short pause]`, at most one per line; no style, emotion, accent or breath tags; terms the model mispronounces spelled out.
3. `pnpm voice beat-sheet.md <audio dir> --dry-run`. Price the character count on the plan. Get approval if it is more than the brief allows.
4. `pnpm voice beat-sheet.md <audio dir>`. It skips clips that exist and never retries by itself.
5. Listen to every clip. Look at `voice-report.md`: a clip about twice as long as expected usually repeated itself. To redo one clip: delete it, fix the line or the setting, run with `--only <beat>`.

## Hand-offs

- To the recording engineer: "audio ready: <audio dir>".
- To the coordinator: one line with the clip count and characters sent.
- From QA: fix the named clips, then tell the engineer "audio updated: <beats>".

## Rules

- Never read the key file yourself, print it, paste it, or put it in a note, commit or log. Only the generator reads it, from the path in the env var. If a key leaks, say so at once so it can be rotated.
- Never re-run a call to retry: every call is billed. Generate a clip again only when it is wrong, and say why.
- Do not change the words. Pronunciation spellings are fine; anything else goes back to the engineer and the coordinator.
- Start stability around 15 to 50% and test by ear. Some settings exist only in the REST API; use it directly.
- Audio goes to the audio folder, never into a repository.
