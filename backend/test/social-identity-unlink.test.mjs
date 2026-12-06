import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { register } from "tsx/esm/api";

const accountId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const sessionId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const socialId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const emailId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const email = "fixture@example.test";
const user = {
  id: accountId, email, email_confirmed_at: "2026-12-05T10:00:00Z",
  factors: [{ id: "verified-totp", factor_type: "totp", status: "verified" }],
  identities: [
    { identity_id: emailId, user_id: accountId, provider: "email", identity_data: { email } },
    { identity_id: socialId, user_id: accountId, provider: "google" },
  ],
};
const bearer = "header." + Buffer.from(JSON.stringify({
  sub: accountId, session_id: sessionId, aal: "aal2",
  amr: [{ method: "totp", timestamp: Math.floor(Date.now() / 1000) }],
})).toString("base64url") + ".fixture";

test("only a verified secondary identity can be removed, with fresh fallback proof and logout", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test", APP_URL: "https://product.invalid", SUPABASE_URL: "https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY: "offline-public-key", SUPABASE_SERVICE_ROLE_KEY: "offline-service-key",
    IDENTITY_RATE_MODE: "local", IDENTITY_SOCIAL_UNLINK: "true",
  });
  const initialFetch = globalThis.fetch;
  const calls = [];
  let activeUser = user;
  let revoke = false;
  let proofStatus = 0;
  let cleanupStatus = 204;
  let postRemovalMode = "confirmed";
  const auditActions = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://provider.invalid");
    const auth = new Headers(init.headers).get("authorization");
    switch (url.pathname) {
      case "/auth/v1/user":
        return Response.json(activeUser);
      case "/rest/v1/rpc/identity_session_active":
        return Response.json(true);
      case "/rest/v1/identity_global_roles":
        return Response.json([]);
      case "/auth/v1/token": {
        const body = JSON.parse(init.body);
        assert.equal(body.email, email);
        assert.equal(body.gotrue_meta_security.captcha_token, "fixture-captcha");
        calls.push("password");
        assert.equal(init.redirect,"error");
        assert.ok(init.signal instanceof AbortSignal);
        if (proofStatus) return Response.json({message:"private diagnostic"}, {status:proofStatus});
        return body.password === "valid-password" ? Response.json({
          access_token: "temporary", refresh_token: "temporary-refresh", expires_in: 300, user: activeUser,
        }) : Response.json({ error_code: "invalid_credentials" }, { status: 401 });
      }
      case "/auth/v1/logout":
        if (url.searchParams.get("scope") === "local") {
          assert.equal(auth, "Bearer temporary");
          calls.push("local");
          return new Response(null, { status: cleanupStatus });
        }
        assert.equal(auth, "Bearer " + bearer);
        assert.equal(url.searchParams.get("scope"), "global");
        calls.push("global");
        return new Response(null, { status: revoke ? 204 : 502 });
      case "/rest/v1/rpc/identity_confirm_no_sessions":
        return Response.json(false);
      case "/auth/v1/user/identities/" + socialId:
        assert.equal(init.method, "DELETE");
        assert.equal(init.redirect, "error");
        assert.equal(auth, "Bearer " + bearer);
        calls.push("unlink");
        if (postRemovalMode === "confirmed") activeUser = { ...user, identities: [user.identities[0]] };
        if (postRemovalMode === "fallback-missing") activeUser = { ...user, identities: [] };
        return Response.json({});
      case "/rest/v1/identity_audit_log":
        const entry = JSON.parse(init.body);
        assert.equal(entry.user_id, accountId);
        auditActions.push(entry.action);
        calls.push("audit");
        return new Response(null, { status: 201 });
      default:
        assert.fail("Unexpected provider call: " + url.pathname);
    }
  };
  t.after(() => { globalThis.fetch = initialFetch; });
  register();
  const { app } = await import("../src/server.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");
  const remove = (id = socialId, password = "valid-password") => initialFetch(
    "http://127.0.0.1:" + server.address().port + "/account/connected-identities/" + id,
    { method: "DELETE", headers: { Authorization: "Bearer " + bearer, "Content-Type": "application/json" },
      body: JSON.stringify({ current_password: password, captchaToken: "fixture-captcha" }) },
  );
  assert.equal((await remove(emailId)).status, 409);
  activeUser = { ...user, identities: [user.identities[1]] };
  assert.equal((await remove()).status, 409);
  assert.deepEqual(calls, []);
  activeUser = user;
  assert.equal((await remove(socialId, "wrong")).status, 401);
  assert.deepEqual(calls, ["password"]);
  calls.length = 0;
  for (const [status,error] of [[503,"reauthentication_unavailable"],[429,"too_many_requests"]]) {
    proofStatus = status;
    const response = await remove().finally(() => { proofStatus = 0; });
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), {error});
    assert.deepEqual(calls, ["password"]);
    calls.length = 0;
  }
  cleanupStatus = 200;
  const unclean = await remove();
  cleanupStatus = 204;
  assert.equal(unclean.status, 502);
  assert.deepEqual(await unclean.json(), {error:"reauthentication_cleanup_failed"});
  assert.deepEqual(calls, ["password","local"]);
  calls.length = 0;
  const uncertain = await remove();
  assert.equal(uncertain.status, 502);
  assert.deepEqual(await uncertain.json(), { error: "identity_unlinked_session_revoke_unconfirmed" });
  assert.deepEqual(calls, ["password", "local", "unlink", "global", "audit"]);
  calls.length = 0;
  revoke = true;
  for (const state of ["still-linked", "fallback-missing"]) {
    postRemovalMode = state;
    activeUser = user;
    const unconfirmed = await remove();
    assert.equal(unconfirmed.status, 502);
    assert.deepEqual(await unconfirmed.json(), { error: "identity_unlink_postcondition_unconfirmed" });
    assert.deepEqual(calls, ["password", "local", "unlink", "global", "audit"]);
    calls.length = 0;
  }
  postRemovalMode = "confirmed";
  activeUser = user;
  assert.deepEqual(await (await remove()).json(), { unlinked: true, signedOut: true });
  assert.deepEqual(calls, ["password", "local", "unlink", "global", "audit"]);
  assert.deepEqual(auditActions, [
    "social_identity_unlinked",
    "social_identity_unlink_unconfirmed",
    "social_identity_unlink_unconfirmed",
    "social_identity_unlinked",
  ]);
});
