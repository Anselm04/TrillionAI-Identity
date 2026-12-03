import assert from 'node:assert/strict';
import test from 'node:test';
import { validateRegistration } from '../src/validation.ts';

test('registration accepts a 72-byte password and rejects a 73-byte password without truncation', () => {
  const address = 'signup@example.invalid';
  const ascii = 'x'.repeat(72);
  const multibyte = '\u00e9'.repeat(36);
  for (const password of [ascii, multibyte]) {
    assert.equal(validateRegistration(address, password, password), null);
    assert.notEqual(validateRegistration(address, password + 'x', password + 'x'), null);
  }
});
