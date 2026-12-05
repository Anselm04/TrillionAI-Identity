import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {register} from 'tsx/esm/api';

test('readiness requires both the Auth listener and the role store while liveness is independent', async t => {
  Object.assign(process.env, {
    NODE_ENV:'test', APP_URL:'https://identity.invalid', SUPABASE_URL:'https://provider.invalid',
    SUPABASE_PUBLISHABLE_KEY:'offline-public-key', SUPABASE_SERVICE_ROLE_KEY:'offline-service-role-key',
    IDENTITY_RATE_MODE:'local',
  });
  const localFetch = globalThis.fetch;
  let authStatus=200, roleStatus=200, authBody;
  const probes=[];
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin,'https://provider.invalid');
    assert.ok(options.signal instanceof AbortSignal);
    const apikey = new Headers(options.headers).get('apikey');
    probes.push(url.pathname);
    if (url.pathname==='/auth/v1/health') {
      assert.equal(apikey,'offline-public-key');
      assert.equal(options.redirect,'error');
      return authBody ? authBody() : Response.json({name:'GoTrue',version:'fixture'},{status:authStatus});
    }
    assert.equal(url.pathname,'/rest/v1/identity_global_roles');
    assert.equal(apikey,'offline-service-role-key');
    return Response.json(roleStatus===200 ? [] : {message:'fixture provider detail'},{status:roleStatus});
  };
  t.after(() => {globalThis.fetch=localFetch;});
  register();
  const {app}=await import('../src/server.ts');
  const server=app.listen(0,'127.0.0.1');
  t.after(() => new Promise(resolve=>server.close(resolve)));
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;

  authStatus=503;
  const down=await localFetch(base+'/ready');
  assert.equal(down.status,503);
  assert.deepEqual(await down.json(),{status:'not_ready'});
  assert.equal(down.headers.get('cache-control'),'no-store');
  assert.equal((await localFetch(base+'/health')).status,200);
  assert.equal(probes.length,2,'liveness does not add provider traffic');
  authStatus=200;
  roleStatus=503;
  const storeDown=await localFetch(base+'/ready');
  assert.equal(storeDown.status,503);
  assert.deepEqual(await storeDown.json(),{status:'not_ready'});
  roleStatus=200;
  for (const body of [
    () => new Response(null,{status:204}),
    () => new Response('<html>Maintenance</html>',{headers:{'content-type':'text/html'}}),
    () => Response.json({status:'ok'}),
    () => Response.json({name:'GoTrue',version:'fixture'},{status:206}),
    () => Response.json({name:'GoTrue',version:'fixture',description:' '.repeat(4096)}),
    () => new Response('{broken json',{headers:{'content-type':'application/json'}}),
  ]) {
    authBody=body;
    const invalid=await localFetch(base+'/ready');
    assert.equal(invalid.status,503);
    assert.deepEqual(await invalid.json(),{status:'not_ready'});
  }
  authBody=() => Response.json({name:'GoTrue',version:''});
  const recovered=await localFetch(base+'/ready');
  assert.equal(recovered.status,200);
  assert.deepEqual(await recovered.json(),{status:'ready'});
});
