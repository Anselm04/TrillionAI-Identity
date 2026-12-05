import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { register } from 'tsx/esm/api';

test('browser origin policy rejects disallowed origins without treating them as service failures', async t => {
  Object.assign(process.env, {
    NODE_ENV: 'test', APP_URL: 'https://identity.invalid', SUPABASE_URL: 'https://provider.invalid',
    ALLOWED_ORIGINS: 'https://Product.invalid:443/', SUPABASE_PUBLISHABLE_KEY: 'offline-public-key',
    SUPABASE_SERVICE_ROLE_KEY: 'offline-service-role-key', IDENTITY_RATE_MODE: 'local',
  });
  register();
  const {app} = await import('../src/server.ts');
  const server = app.listen(0,'127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server,'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const preflight = origin => fetch(base+'/account/profile',{
    method:'OPTIONS',
    headers:{origin,'access-control-request-method':'PATCH','access-control-request-headers':'authorization, content-type'},
  });

  for (const origin of ['https://identity.invalid','https://product.invalid']) {
    const allowed = await preflight(origin);
    assert.equal(allowed.status,204);
    assert.equal(allowed.headers.get('access-control-allow-origin'),origin);
    assert.equal(allowed.headers.get('access-control-allow-credentials'),null);
    assert.match(allowed.headers.get('access-control-allow-headers') ?? '',/authorization/i);
    assert.match(allowed.headers.get('vary') ?? '',/\borigin\b/i);
    assert.equal(allowed.headers.get('cache-control'),'no-store');
  }

  for (const origin of ['https://unconfigured.invalid','null']) {
    for (const response of [await preflight(origin),await fetch(base+'/account/profile',{headers:{origin}})]) {
      assert.equal(response.status,403);
      assert.deepEqual(await response.json(),{error:'origin_not_allowed'});
      assert.equal(response.headers.get('access-control-allow-origin'),null);
      assert.equal(response.headers.get('access-control-allow-credentials'),null);
      assert.equal(response.headers.get('cache-control'),'no-store');
    }
  }

  // An Origin is not an authentication factor. Neither an allowed browser
  // origin nor an ordinary request from a native/CLI caller proves identity.
  for (const headers of [{origin:'https://product.invalid',cookie:'session=synthetic'},{}]) {
    const denied = await fetch(base+'/account/profile',{headers});
    assert.equal(denied.status,401);
  }
});
