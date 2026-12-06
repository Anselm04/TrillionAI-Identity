import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { register } from "tsx/esm/api";
import { accountRateKey } from "../src/shared-rate.ts";

test("shared auth quota preserves distinct login, recovery and outage outcomes", { timeout: 15_000 }, async t => {
  const address = "customer@example.test";
  const secret = "synthetic-auth-quota-fixture-key-0001";
  const loginKey = accountRateKey(secret, "login", address, "127.0.0.1");
  const deliveryKey = accountRateKey(secret, "email-delivery", address);
  Object.assign(process.env, {
    NODE_ENV: "test", APP_URL: "https://product.invalid", SUPABASE_URL: "https://auth.invalid",
    SUPABASE_PUBLISHABLE_KEY: "fixture-public", SUPABASE_SERVICE_ROLE_KEY: "fixture-service",
    IDENTITY_RATE_MODE: "shared", IDENTITY_RATE_SECRET: secret, TRUST_PROXY_HOPS: "0",
    IDENTITY_LOGIN_DENIAL_SIGNAL: "false",
  });
  const upstream = globalThis.fetch;
  const authCalls = [];
  const unexpected = [];
  let heldKey;
  let outage = false;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://auth.invalid");
    if (url.pathname === "/rest/v1/rpc/identity_rate_hit" ||
        url.pathname === "/rest/v1/rpc/identity_rate_rolling_hit") {
      const { p_key } = JSON.parse(init.body);
      assert.match(p_key, /^[0-9a-f]{64}$/);
      if (p_key === heldKey && outage) return Response.json({}, { status: 503 });
      const allowed = p_key !== heldKey;
      return Response.json({
        allowed, remaining: allowed ? 18 : 0, reset_epoch: Math.floor(Date.now() / 1000) + 60,
      });
    }
    if (url.pathname === "/auth/v1/recover") {
      authCalls.push("recovery");
      return Response.json({});
    }
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      authCalls.push("login");
      return Response.json({ error_code: "invalid_credentials", msg: "Fixture rejection" }, { status: 400 });
    }
    unexpected.push(url.pathname);
    throw Error("Unexpected outbound fixture call");
  };
  t.after(() => { globalThis.fetch = upstream; });
  register();
  const { app } = await import("../src/server.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  await once(server, "listening");
  const send = async (route, payload) => {
    const response = await upstream(`http://127.0.0.1:${server.address().port}/auth/${route}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: address, ...payload }), signal: AbortSignal.timeout(3_000),
    });
    return { status: response.status, body: await response.json(), retryAfter: response.headers.get("Retry-After") };
  };
  const login = () => send("login", { password: "synthetic-password" });
  const recover = () => send("forgot");

  const requested = await recover();
  assert.equal(requested.status, 202);
  assert.deepEqual(authCalls, ["recovery"]);

  heldKey = deliveryKey;
  assert.deepEqual(await recover(), requested);
  assert.deepEqual(authCalls, ["recovery"]);
  assert.deepEqual(await login(), { status: 401, body: { error: "invalid_credentials" }, retryAfter: null });
  assert.deepEqual(authCalls, ["recovery", "login"]);

  heldKey = loginKey;
  const limited = await login();
  assert.equal(limited.status, 429);
  assert.deepEqual(limited.body, { error: "too_many_requests" });
  assert.match(limited.retryAfter, /^[1-9][0-9]*$/);
  assert.ok(Number(limited.retryAfter) <= 900);
  assert.deepEqual(authCalls, ["recovery", "login"]);
  assert.deepEqual(await recover(), requested);
  assert.deepEqual(authCalls, ["recovery", "login", "recovery"]);

  outage = true;
  const unavailable = { status: 503, body: { error: "rate_limit_unavailable" }, retryAfter: null };
  assert.deepEqual(await login(), unavailable);
  heldKey = deliveryKey;
  assert.deepEqual(await recover(), unavailable);
  assert.deepEqual(authCalls, ["recovery", "login", "recovery"]);
  assert.deepEqual(unexpected, []);
});
