import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmedOptionalEmailPreference, readOptionalEmailPreference } from '../src/communication-preference.ts';

test('missing or malformed preference is unknown, not a confirmed opt-out', () => {
  for (const value of [null, undefined, {}, { optional_email_updates: 'false' }, { optional_email_updates: 1 }]) {
    assert.equal(readOptionalEmailPreference(value), null);
  }
  assert.equal(readOptionalEmailPreference({ optional_email_updates: true }), true);
  assert.equal(readOptionalEmailPreference({ optional_email_updates: false }), false);
});

test('only the complete HTTP 200 receipt confirms a read or change', () => {
  for (const status of [undefined, 201, 202, 204, 503]) {
    assert.equal(confirmedOptionalEmailPreference(status, { optional_email_updates: true }), null);
  }
  for (const data of [[], null, {}, { optional_email_updates: "false" },
      { optional_email_updates: true, accepted: true }, Object.create({ optional_email_updates: true })]) {
    assert.equal(confirmedOptionalEmailPreference(200, data), null);
  }
  assert.equal(confirmedOptionalEmailPreference(200, { optional_email_updates: true }), true);
  assert.equal(confirmedOptionalEmailPreference(200, { optional_email_updates: false }), false);
});
