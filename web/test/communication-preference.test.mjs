import assert from 'node:assert/strict';
import test from 'node:test';
import { readOptionalEmailPreference } from '../src/communication-preference.ts';

test('missing or malformed preference is unknown, not a confirmed opt-out', () => {
  for (const value of [null, undefined, {}, { optional_email_updates: 'false' }, { optional_email_updates: 1 }]) {
    assert.equal(readOptionalEmailPreference(value), null);
  }
  assert.equal(readOptionalEmailPreference({ optional_email_updates: true }), true);
  assert.equal(readOptionalEmailPreference({ optional_email_updates: false }), false);
});
