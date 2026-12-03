import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { register } from 'tsx/esm/api';

test('registration rejects over-limit UTF-8 values without calling the provider', async t => {
  Object.assign(process.env, {
    NODE_ENV: 'test', APP_URL: 'https://identity.invalid', SUPABASE_URL: 'https://provider.invalid',
    SUPABASE_PUBLISHABLE_KEY: 'offline-public-key', SUPABASE_SERVICE_ROLE_KEY: 'offline-service-role-key',
    IDENTITY_RATE_MODE: 'local',
  });
  const loopbackFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    assert.equal(new URL(input).pathname, '/auth/v1/signup');
    assert.equal(Buffer.byteLength(JSON.parse(init.body).password, 'utf8'), 72);
    calls++;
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
  assert.equal(calls, 2);
});
