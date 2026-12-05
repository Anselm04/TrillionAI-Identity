import assert from 'node:assert/strict';
import test from 'node:test';
import { observeConnectedAccounts } from '../src/connected-account-load.ts';

test('the view reports unavailable once and ignores a late result', async () => {
  let reads = 0;
  let late;
  const settled = [];
  await new Promise(resolve => observeConnectedAccounts(
    () => { reads++; return new Promise(done => { late = done; }); },
    result => { settled.push(result); resolve(); }, 5,
  ));
  assert.equal(reads, 1);
  late(['apple']);
  await Promise.resolve();
  assert.deepEqual(settled, ['unavailable']);
});

test('timely labels are retained and disposed reads never update the view', async () => {
  const ready = await new Promise(resolve => observeConnectedAccounts(async () => ['email'], resolve, 100));
  assert.deepEqual(ready, { accounts: ['email'] });
  let complete;
  const seen = [];
  const dispose = observeConnectedAccounts(
    () => new Promise(resolve => { complete = resolve; }),
    result => seen.push(result),
  );
  await Promise.resolve();
  dispose();
  complete(['google']);
  await Promise.resolve();
  assert.deepEqual(seen, []);
});

test('disposal before dispatch starts no provider read', async () => {
  let reads = 0;
  observeConnectedAccounts(async () => { reads++; return []; }, () => assert.fail())();
  await Promise.resolve();
  assert.equal(reads, 0);
});
