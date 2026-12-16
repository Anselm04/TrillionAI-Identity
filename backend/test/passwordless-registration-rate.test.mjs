import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { register } from "tsx/esm/api";

test("passwordless registration resend shares the local abuse limit", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "https://identity.invalid",
    SUPABASE_URL: "https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY: "offline-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "offline-service-role-key",
    IDENTITY_RATE_MODE: "local",
  });
  const loopback = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return Response.json({});
  };
  t.after(() => { globalThis.fetch = loopback; });
  register();
  const { app } = await import("../src/server.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const send = () => loopback(origin + "/auth/passwordless/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "person@example.test" }),
  });
  for (let i = 0; i < 20; i++) {
    const response = await send();
    assert.equal(response.status, 202, "resend " + i);
  }
  const blocked = await send();
  assert.equal(blocked.status, 429);
  assert.equal(calls, 20);
});
