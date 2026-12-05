import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("public password sign-in keeps credential denials generic and operational errors distinct", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "https://app.invalid",
    SUPABASE_URL: "https://supabase.invalid",
    SUPABASE_PUBLISHABLE_KEY: "offline-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "offline-service-role-key",
    IDENTITY_RATE_MODE: "local",
  });
  const loopbackFetch = globalThis.fetch;
  let grant;
  let called = 0;
  let observedSignal;
  let observedRedirect;
  globalThis.fetch = async (input, init) => {
    assert.equal(new URL(input).href, "https://supabase.invalid/auth/v1/token?grant_type=password");
    called++;
    observedSignal = init?.signal;
    observedRedirect = init?.redirect;
    if (grant.networkError) throw new TypeError("synthetic upstream transport failure");
    if (grant.stall) {
      return new Promise((_,reject)=>{
        const fallback=setTimeout(()=>reject(new Error("fixture deadline guard")),10_000);
        observedSignal?.addEventListener("abort", ()=>{
          clearTimeout(fallback);
          reject(observedSignal.reason);
        }, { once: true });
      });
    }
    return Response.json(grant.body, { status: grant.status });
  };
  t.after(() => { globalThis.fetch = loopbackFetch; });
  register();
  const { app } = await import("../src/server.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");

  const login = body => loopbackFetch("http://127.0.0.1:" + server.address().port + "/auth/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const credentials = { email: "identity@example.test", password: "synthetic test password" };
  const denied = { error: "invalid_credentials" };
  const malformed = await login({ email: "not-an-address" });
  assert.equal(malformed.status, 401);
  assert.deepEqual(await malformed.json(), denied);
  assert.equal(called, 0);

  for (const code of ["invalid_credentials", "email_not_confirmed"]) {
    grant = { status: 400, body: { error_code: code, msg: "Provider detail stays private" } };
    const rejected = await login(credentials);
    assert.equal(rejected.status, 401);
    assert.equal(rejected.headers.get("cache-control"), "no-store");
    assert.deepEqual(await rejected.json(), denied);
  }

  // An incomplete provider success may not release credentials or start a login audit.
  grant = { status: 200, body: {
    access_token: "fixture-access", refresh_token: "fixture-refresh",
    expires_in: 300, token_type: "bearer", user: { id: "synthetic-account" },
  } };
  const unverified = await login(credentials);
  assert.equal(unverified.status, 401);
  assert.deepEqual(await unverified.json(), denied);

  for (const [status, error] of [[429, "too_many_requests"], [503, "authentication_unavailable"]]) {
    grant = { status, body: { error_code: "fixture_operational_error", msg: "Provider detail stays private" } };
    const unavailable = await login(credentials);
    assert.equal(unavailable.status, status);
    assert.deepEqual(await unavailable.json(), { error });
  }
  assert.equal(called, 5);

  grant = { networkError: true };
  const transportFailure = await login(credentials);
  assert.equal(transportFailure.status, 503);
  assert.deepEqual(await transportFailure.json(), {error:"authentication_unavailable"});
  assert.equal(called, 6);

  grant = { stall: true };
  const stalled = await login(credentials);
  assert.equal(stalled.status, 503);
  assert.deepEqual(await stalled.json(), {error:"authentication_unavailable"});
  assert.equal(observedRedirect, "error");
  assert.equal(observedSignal?.aborted, true, "the upstream grant is actually aborted");
  assert.equal(called, 7, "no retry or audit occurs for an incomplete grant");
});
