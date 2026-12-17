# QA report: <video name>

Cut checked: <file>, <date>. Mode: voiced | silent | narrated. Reviewer: <who; must not have made the cut>.
Beat sheet at <commit or date>. Claim check: <path>.

## Verdict

<ready | must-fix left: N>

## Must-fix

| # | Beat | Time | What is wrong | Owner | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | 2.3 | 01:12.4 | <line ends after the next beat starts by 0.6 s> | recording engineer | open |

## Should-fix

| # | Beat | Time | What | Owner |
| --- | --- | --- | --- | --- |

## Checks

**Transcript** (voiced or narrated): word timestamps from <tool>, compared with the beat sheet.

| Beat | Expected | Heard | Issue |
| --- | --- | --- | --- |

Missing lines: <none>. Repeated lines: <none>. Tags read aloud: <none>. Mispronounced: <none>.

**Levels:** each line within 1 LU of -16 LUFS: <yes / list>. Full cut: <LUFS integrated, dBTP true peak>. Clipping: <none>. Dropouts: <none>. End fade: picture and sound together <yes/no>.

**Sync:** every line after its screen settles and before the next beat: <yes / list>. Every number said while on screen: <yes / list>.

**Frames** (`qa-frames/`, start, middle and end of each beat): pointer on the right thing, numbers match, nothing loading, clean title and end cards, no credentials visible: <yes / list>.

**Captions** (silent): readable for the whole hold, not covering what they describe: <yes / list>.

**Picture:** 3840x2160 master and 1920x1080 copy, 30 fps constant, no soft text, no frozen frames: <yes / list>.

## Re-checks

| Date | Cut | Must-fix left |
| --- | --- | --- |
