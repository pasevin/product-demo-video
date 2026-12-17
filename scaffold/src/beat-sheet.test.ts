import assert from 'node:assert/strict';
import { test } from 'node:test';

import { captionSeconds, estimateHold, holdsFor, lineProblems, parseBeatSheet, parseDurations, speechSeconds } from './beat-sheet.js';

const SHEET = `# Example

## Part 1: Add a task

| Beat | On screen | Voiceover | Caption | Hold (s) |
| --- | --- | --- | --- | --- |
| 1.1 | Empty list | "This is the task list." | A task list | - |
| 1.2 | Typing | "We add a task. [pause] It shows at once." | - | |
| 1.3 | Counter | - | One task left | 4 |

Some text between tables.

| Beat | Voiceover |
| --- | --- |
| 2.1 | Done. |
`;

test('parses beats from every table, by column name', () => {
  const beats = parseBeatSheet(SHEET);
  assert.deepEqual(
    beats.map((beat) => beat.id),
    ['1.1', '1.2', '1.3', '2.1'],
  );
  assert.equal(beats[0]?.voiceover, 'This is the task list.');
  assert.equal(beats[0]?.caption, 'A task list');
  assert.equal(beats[1]?.caption, null);
  assert.equal(beats[2]?.holdSeconds, 4);
  assert.equal(beats[3]?.part, 2);
  assert.equal(beats[3]?.caption, null);
});

test('refuses a repeated beat and a bad hold', () => {
  assert.throws(() => parseBeatSheet('| Beat |\n| --- |\n| 1.1 |\n| 1.1 |\n'), /appears twice/u);
  assert.throws(() => parseBeatSheet('| Beat | Hold (s) |\n| --- | --- |\n| 1.1 | soon |\n'), /not a number/u);
});

test('reading pace: speech by words (tags not counted), captions by length', () => {
  assert.equal(speechSeconds('one two three four'), 3.02);
  assert.equal(speechSeconds('one [pause] two'), 2.26);
  assert.equal(captionSeconds('short'), 2.5);
  assert.equal(captionSeconds('a'.repeat(45)), 4);
});

test('silent holds cover both the caption and the line; a written hold wins', () => {
  const [first, second, third] = parseBeatSheet(SHEET);
  assert.ok(first !== undefined && second !== undefined && third !== undefined);
  assert.equal(estimateHold(first, 'silent'), Math.max(speechSeconds('This is the task list.'), captionSeconds('A task list')));
  assert.equal(estimateHold(first, 'voiced'), speechSeconds('This is the task list.'));
  assert.equal(estimateHold(third, 'silent'), 4);
});

test('voiced holds come from clips plus the breath', () => {
  const beats = parseBeatSheet(SHEET);
  const holds = holdsFor({ beats, mode: 'voiced', durations: { '1.1': 2.5 }, breathSeconds: 0.4 });
  assert.equal(holds.get('1.1'), 2.9);
  assert.equal(holds.get('1.3'), 4);
  assert.throws(() => holdsFor({ beats, mode: 'voiced', durations: { '9.9': 1 }, breathSeconds: 0.4 }), /does not have/u);
});

test('only one [pause] or [short pause] per line', () => {
  assert.deepEqual(lineProblems('Fine. [pause] Still fine.'), []);
  assert.equal(lineProblems('[excited] Hello').length, 1);
  assert.equal(lineProblems('A [pause] B [short pause] C').length, 1);
});

test('durations must be positive numbers', () => {
  assert.deepEqual(parseDurations('{"1.1": 2}', 'd'), { '1.1': 2 });
  assert.throws(() => parseDurations('{"1.1": 0}', 'd'), /positive/u);
  assert.throws(() => parseDurations('[]', 'd'), /expected/u);
});
