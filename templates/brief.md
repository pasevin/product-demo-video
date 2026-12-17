# Brief: <role> · <task>

Written by <coordinator> on <date>. Save as `briefs/<role>-<task>.md`. A fresh agent must be able to do the task from this file alone.

## Read first

- `SKILL.md` (the playbook) and `roles/<role>.md` (your role).
- <beat sheet path>, <claim check path>, <earlier QA report>, <anything else>.

## Task

<What to do, in a few lines. One task per brief.>

## Inputs

- Product: <repo, branch or commit, how to start a fresh environment>
- Beat sheet: <path>
- Audio folder (voiced): <path>
- Run folder: <path>
- Mode: voiced | silent | narrated

## Outputs (exact paths)

- <path/file>: <what it holds>
- <path/file>: <what it holds>

## Rules for this task

- Outputs go to the run or audio folder, never into a repository.
- No secrets in chat, notes, commits or logs.
- <task-specific rules: what not to change, what needs approval>

## Decisions already made

- <decision, by whom, date>

## Hand-off

When done: tell <next role> "<message, for example: audio ready: <path>>" and tell <coordinator> in one line. If blocked on a decision only the person can make, tell <coordinator> what and why.
