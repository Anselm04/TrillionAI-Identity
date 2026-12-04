import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { register } from 'tsx/esm/api';

test('registration enforces the code-point minimum and UTF-8 maximum before the provider', async t => {
  Object.assign(process.env, {
    NODE_ENV: 'test', APP_URL: 'https://identity.invalid', SUPABASE_URL: 'https://provider.invalid',
    SUPABASE_PUBLISHABLE_KEY: 'offline-public-key', SUPABASE_SERVICE_ROLE_KEY: 'offline-service-role-key',
    IDENTITY_RATE_MODE: 'local',
  });
  const loopbackFetch = globalThis.fetch;
  const providerByteLengths = [];
  globalThis.fetch = async (input, init) => {
    assert.equal(new URL(input).pathname, '/auth/v1/signup');
    providerByteLengths.push(Buffer.byteLength(JSON.parse(init.body).password, 'utf8'));
    return Response.json({ user: null, session: null });
  };
  t.after(() => { globalThis.fetch = loopbackFetch; });
  register();
  const { app } = await import('../src/server.ts');
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');

  const signup = password => loopbackFetch('http://127.0.0.1:' + server.address().port + '/auth/register', {
    method: 'POST', headers: {'content-type':'application/json'},
    body: JSON.stringify({email:'input@example.invalid',password}),
  });
  for (const fitting of ['x'.repeat(72), '\u00e9'.repeat(36)]) {
    assert.equal((await signup(fitting)).status, 202);
    assert.equal((await signup(fitting + 'x')).status, 400);
  }
  for (const fitting of ['x'.repeat(12), '🪵'.repeat(12)]) {
    assert.equal((await signup(fitting)).status, 202);
    assert.equal((await signup([...fitting].slice(1).join(''))).status, 400);
  }
  assert.deepEqual(providerByteLengths, [72, 72, 12, 48]);
});
