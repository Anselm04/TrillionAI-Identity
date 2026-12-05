import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { register } from "tsx/esm/api";

test("Identity forwards a bounded optional CAPTCHA proof only to its Auth provider", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "https://identity.invalid",
    SUPABASE_URL: "https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY: "offline-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "offline-service-role-key",
    IDENTITY_RATE_MODE: "local",
    IDENTITY_EMAIL_LINK_SIGN_IN: "true",
  });
  const request = globalThis.fetch;
  const calls = [];
  let deletionProofMode = "wrong";
  let recoveryReply;
  const token = "synthetic-opaque-captcha-proof";
  const user = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "candidate@example.test",
    email_confirmed_at: "2026-01-01T00:00:00Z" };
  const bearer = "header." + Buffer.from(JSON.stringify({
    sub: user.id, session_id: "11111111-1111-4111-8111-111111111111", aal: "aal1", amr: [],
  })).toString("base64url") + ".fixture";
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://provider.invalid");
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/rpc/identity_session_active") return Response.json(true);
    if (url.pathname === "/rest/v1/identity_global_roles") return Response.json([]);
    assert.equal(new Headers(init.headers).get("apikey"), "offline-public-key");
    if (url.pathname === "/auth/v1/logout") {
      assert.equal(init.redirect,"error");
      assert.ok(init.signal instanceof AbortSignal);
      assert.equal(new Headers(init.headers).get("authorization"),"Bearer temporary");
      assert.equal(url.searchParams.get("scope"),"local");
      calls.push({ path:url.pathname });
      return new Response(null,{status:200});
    }
    calls.push({ path: url.pathname, token: JSON.parse(init.body).gotrue_meta_security?.captcha_token });
    if (url.pathname === "/auth/v1/token") {
      assert.equal(init.redirect,"error");
      assert.ok(init.signal instanceof AbortSignal);
      if (deletionProofMode === "offline") return Response.json({message:"private diagnostic"},{status:503});
      if (deletionProofMode === "throttled") return Response.json({message:"private rate limit"},{status:429});
      if (deletionProofMode === "valid") return Response.json({
        access_token:"temporary",refresh_token:"temporary-refresh",expires_in:300,user,
      });
      return Response.json({ error_code: "captcha_failed", msg: "private CAPTCHA diagnostic" }, { status: 400 });
    }
    if (url.pathname === "/auth/v1/recover" && recoveryReply) {
      assert.equal(init.redirect, "error");
      assert.ok(init.signal instanceof AbortSignal);
      return Response.json({ error_code: recoveryReply.code, msg: "private recovery diagnostic" }, {status:recoveryReply.status});
    }
    return Response.json({});
  };
  t.after(() => { globalThis.fetch = request; });
  register();
  const { app } = await import("../src/server.ts");
  const { hooks } = await import("../src/hooks.ts");
  hooks.listSubscriptions = async () => assert.fail("Failed password proof must stop before subscription lookup");
  hooks.cancelSubscription = async () => assert.fail("Failed password proof must stop before cancellation");
  hooks.deleteUserData = async () => assert.fail("Failed password proof must stop before deletion");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");

  const origin = "http://127.0.0.1:" + server.address().port;
  const post = (path, body) => request(origin + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "candidate@example.test", ...body }),
  });
  for (const [path, providerPath, fields, status] of [
    ["/auth/register", "/auth/v1/signup", { password: "password fixture" }, 202],
    ["/auth/resend", "/auth/v1/resend", {}, 202],
    ["/auth/passwordless/email", "/auth/v1/otp", {}, 202],
    ["/auth/passwordless/link", "/auth/v1/otp", { codeChallenge: "A".repeat(43) }, 202],
    ["/auth/forgot", "/auth/v1/recover", {}, 202],
    ["/auth/login", "/auth/v1/token", { password: "password fixture" }, 401],
  ]) {
    const response = await post(path, { ...fields, captchaToken: token });
    assert.equal(response.status, status, path);
    assert.deepEqual(calls.at(-1), { path: providerPath, token });
    assert.doesNotMatch(await response.text(), /private CAPTCHA diagnostic|synthetic-opaque/);
  }
  for (const code of ["user_not_found", "email_not_found", "over_email_send_rate_limit"]) {
    recoveryReply = {code,status:code==="over_email_send_rate_limit"?429:400};
    const response = await post("/auth/forgot", {captchaToken:token});
    assert.equal(response.status,202);
    assert.deepEqual(await response.json(),{message:"If this address is eligible, an email has been requested."});
  }
  for (const [status,code] of [[429,"over_request_rate_limit"],[503,"unexpected_failure"]]) {
    recoveryReply={code,status};
    const response=await post("/auth/forgot",{captchaToken:token});
    assert.equal(response.status,status);
    assert.deepEqual(await response.json(),{error:"recovery_delivery_unavailable"});
  }
  recoveryReply=undefined;
  const count = calls.length;
  for (const captchaToken of ["", "   ", "x".repeat(8193), { token }]) {
    assert.equal((await post("/auth/resend", { captchaToken })).status, 400);
  }
  assert.equal(calls.length, count, "malformed proof must not be sent upstream");

  assert.equal((await post("/auth/resend", {})).status, 202);
  assert.deepEqual(calls.at(-1), { path: "/auth/v1/resend", token: undefined });

  const deleteAccount = () => request(origin + "/account", {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + bearer },
    body: JSON.stringify({ confirm: "DELETE", password: "password fixture", captchaToken: token }),
  });
  const deletion = await deleteAccount();
  assert.equal(deletion.status, 401);
  assert.deepEqual(await deletion.json(), { error: "reauthentication_failed" });
  assert.deepEqual(calls.at(-1), { path: "/auth/v1/token", token });
  deletionProofMode = "offline";
  const offline = await deleteAccount();
  assert.equal(offline.status, 503);
  assert.deepEqual(await offline.json(), {error:"reauthentication_unavailable"});
  deletionProofMode = "throttled";
  const throttled = await deleteAccount();
  assert.equal(throttled.status, 429);
  assert.deepEqual(await throttled.json(), {error:"too_many_requests"});
  const beforeCleanup = calls.length;
  deletionProofMode = "valid";
  const unclean = await deleteAccount();
  assert.equal(unclean.status, 502);
  assert.deepEqual(await unclean.json(), {error:"reauthentication_cleanup_failed"});
  assert.deepEqual(calls.slice(beforeCleanup).map(call=>call.path),["/auth/v1/token","/auth/v1/logout"]);

});
