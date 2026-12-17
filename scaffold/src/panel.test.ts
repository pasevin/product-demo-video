import assert from 'node:assert/strict';
import { test } from 'node:test';

import { foldJson, maskedHeaders, PanelLog } from './panel.js';
import { MASK, Secret, SecretGuard } from './secret.js';

test('foldJson keeps the named fields first and folds the rest', () => {
  const text = foldJson({ extra: 1, status: 'done', id: 'a1', nested: { id: 'b', other: true } }, ['id', 'status', 'nested']);
  assert.equal(text, ['{', '  "id": "a1",', '  "status": "done",', '  "nested": {', '    "id": "b",', '    …', '  },', '  …', '}'].join('\n'));
});

test('foldJson shortens long arrays', () => {
  assert.deepEqual(JSON.parse(foldJson([1, 2, 3, 4, 5], [], 2)), [1, 2, '…']);
});

test('headers mask credentials', () => {
  assert.deepEqual(maskedHeaders({ Authorization: 'Bearer abc.def', 'X-Api-Key': 'k', Accept: 'application/json' }), [
    `Authorization: Bearer ${MASK}`,
    `X-Api-Key: ${MASK}`,
    'Accept: application/json',
  ]);
});

test('a secret never prints, and the guard refuses text holding one', () => {
  const secret = new Secret('s3cr3t-value', 'test key');
  assert.equal(String(secret), MASK);
  assert.equal(JSON.stringify({ secret }), `{"secret":"${MASK}"}`);
  const guard = new SecretGuard();
  guard.hold(secret);
  assert.throws(() => guard.clean('header s3cr3t-value', 'a log'), /refusing/u);
  assert.equal(guard.mask('x s3cr3t-value y'), `x ${MASK} y`);
});

test('the panel log keeps the newest calls', () => {
  const log = new PanelLog(2);
  const call = (path: string) => ({ method: 'GET', path, status: 200, caption: '', headers: [], request: null, response: null });
  log.add(call('/a'));
  log.add(call('/b'));
  assert.deepEqual(
    log.add(call('/c')).map((entry) => entry.path),
    ['/b', '/c'],
  );
});
