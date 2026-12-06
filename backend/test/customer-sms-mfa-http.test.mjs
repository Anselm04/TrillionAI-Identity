import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("optional customer SMS assurance never replaces existing TOTP or authorizes an owner", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test", APP_URL: "https://identity.invalid", SUPABASE_URL: "https://auth.invalid",
    SUPABASE_PUBLISHABLE_KEY: "offline-public-key", SUPABASE_SERVICE_ROLE_KEY: "offline-service-role-key",
    IDENTITY_RATE_MODE: "local", IDENTITY_CUSTOMER_SMS_MFA: "true",
  });
  const phoneId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const totpId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const user = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "fixture@example.invalid",
    email_confirmed_at: "2026-01-01T00:00:00Z", factors: [{ id: phoneId, factor_type: "phone", status: "verified" }] };
  let roles = [];
  const loopback = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.origin, "https://auth.invalid");
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/rpc/identity_session_active") return Response.json(true);
    assert.equal(url.pathname, "/rest/v1/identity_global_roles");
    return Response.json(roles);
  };
  t.after(() => { globalThis.fetch = loopback; });
  register();
  const { app } = await import("../src/server.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");
  const get = (path, aal, method) => {
    const claims = { sub: user.id, session_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", aal,
      amr: [{ method, timestamp: Math.floor(Date.now() / 1000) }] };
    const token = "header." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".fixture";
    return loopback(`http://127.0.0.1:${server.address().port}${path}`, { headers: { authorization: `Bearer ${token}` } });
  };
  const pending = await get("/me", "aal1", "password");
  assert.deepEqual(await pending.json(), { mfa_required: true, mfa_factor_id: phoneId, mfa_factor_type: "sms" });
  assert.equal((await get("/account/profile", "aal1", "password")).status, 401);
  assert.deepEqual(await (await get("/me", "aal2", "otp")).json(), { mfa_required: true, mfa_factor_id: phoneId, mfa_factor_type: "sms" });
  assert.equal((await (await get("/me", "aal2", "mfa/phone")).json()).id, user.id);
  user.factors.push({ id: totpId, factor_type: "totp", status: "verified" });
  assert.deepEqual(await (await get("/me", "aal2", "mfa/phone")).json(), { mfa_required: true, mfa_factor_id: totpId });
  roles = [{ role: "owner" }];
  assert.equal((await get("/owner/ping", "aal2", "mfa/phone")).status, 401);
  assert.equal((await get("/owner/ping", "aal2", "mfa/totp")).status, 200);
});
