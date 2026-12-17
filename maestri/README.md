# Running the roles as a Maestri team

Optional. Everything in the kit works without Maestri; this folder only adds the wiring for running the four roles as agents on a Maestri canvas. The role prompts here are thin: they point at `../SKILL.md` and `../roles/*.md` instead of repeating them.

## 1. Give the video its own floor

Work on a floor of its own, so the team, its notes and its status stay apart from other work. As a Maestro:

```bash
maestri floor create "Demo Video" --dir /path/to/product-with-scaffold
```

Everyone on the floor keeps its status current: `maestri floor status "shots clean, waiting on words" --state working`, `--state blocked` when waiting on the person, `--state review` when the cut is ready.

## 2. Create the roles once

Each file in `roles/` is a role prompt with `<kit>` where the kit's path goes. Create them as global roles (they name no project):

```bash
KIT=/path/to/product-demo-video
role() { maestri role create "$1" "$(sed "s|<kit>|$KIT|g" "$KIT/maestri/roles/$2.md")" --scope global; }
role "Demo Coordinator" coordinator
role "Demo Recording Engineer" recording-engineer
role "Demo Voice Generator" voice-generator
role "Demo QA Reviewer" qa-reviewer
maestri role list
```

## 3. Recruit one agent per role

Run `maestri list` first. If the team is already on the canvas (after a reboot, say), reuse it with `maestri ask` instead of recruiting copies.

```bash
maestri recruit "<codename>" --role "Demo Coordinator" --floor "Demo Video"
maestri recruit "<codename>" --role "Demo Recording Engineer" --floor "Demo Video"
maestri recruit "<codename>" --role "Demo Voice Generator" --floor "Demo Video"   # voiced videos only
maestri recruit "<codename>" --role "Demo QA Reviewer" --floor "Demo Video"
```

Pick your own codenames. For QA, an agent of a different model or tool is a good choice: it did not make the cut and reads it fresh.

## 4. Wire the hand-offs

The roles hand off to each other directly. Connect them so they can:

```bash
maestri connect "<engineer>" "<voice>"
maestri connect "<engineer>" "<qa>"
maestri connect "<voice>" "<qa>"
maestri connect "<coordinator>" "<engineer>"
maestri connect "<coordinator>" "<voice>"
maestri connect "<coordinator>" "<qa>"
```

The hand-offs are `maestri ask` messages of one line that point at a file:

| From | To | Message |
| --- | --- | --- |
| engineer | voice generator | `beat sheet approved: <path>` |
| voice generator | engineer | `audio ready: <audio folder>` |
| engineer | QA | `cut ready: <run folder>` |
| QA | engineer, voice generator | `QA must-fix: <run folder>/qa-report.md, items ...` |
| anyone | coordinator | one line per milestone, or what is blocked |

## 5. Briefs are files

The coordinator writes each task as `briefs/<role>-<task>.md` (from `../templates/brief.md`) in the work folder, then sends one line:

```bash
maestri ask "<engineer>" "Read briefs/recording-engineer-shots.md and do it. When done: maestri ask \"<coordinator>\" \"shots clean: <run folder>\""
```

A replacement agent picks up from the same file, not from chat history. End every task with the line the agent sends back when it is done.

## 6. Keep the team

Once the team works, the person can save it as a partitura (`maestri partitura create "Demo Video"`) and place it again for the next video (`maestri partitura insert "Demo Video"`). Its saved commands resume the old sessions, so check `maestri list` before inserting a second copy. For a fresh team months later, insert it and re-brief from files.
