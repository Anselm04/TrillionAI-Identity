import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { register } from "tsx/esm/api";

const neutral = { message: "If this address is eligible, an email has been requested." };

test("passwordless registration creates no password, phone, or owner and stays neutral", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "https://identity.invalid",
    SUPABASE_URL: "https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY: "offline-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "offline-service-role-key",
    IDENTITY_RATE_MODE: "local",
  });
  const loopback = globalThis.fetch;
  const calls = [];
  let otpReply = null;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.origin, "https://provider.invalid");
    const body = JSON.parse(init.body);
    calls.push({ path: url.pathname, body, redirect: url.searchParams.get("redirect_to") });
    assert.equal(init.redirect, "error");
    if (url.pathname === "/auth/v1/otp" && otpReply) {
      return Response.json({ error_code: otpReply.code, msg: "private provider detail" }, { status: otpReply.status });
    }
    return Response.json({});
  };
  t.after(() => { globalThis.fetch = loopback; });
  register();
  const { app } = await import("../src/server.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const post = (path, body) => loopback(origin + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  const passwordRequired = await post("/auth/register", { email: "person@example.test" });
  assert.equal(passwordRequired.status, 400);
  assert.equal(calls.length, 0);

  for (const body of [
    { email: "not-an-email" },
    { email: "person@example.test", phone: "+6421000000" },
    { email: "person@example.test", password: "synthetic-test-password" },
  ]) {
    const rejected = await post("/auth/passwordless/register", body);
    assert.equal(rejected.status, 400, JSON.stringify(body));
    assert.equal(calls.length, 0);
  }

  for (const claim of ["role", "isOwner", "is_owner", "app_metadata", "aal", "owner", "user_metadata", "data"]) {
    const before = calls.length;
    const privileged = await post("/auth/passwordless/register", {
      email: "person@example.test",
      [claim]: claim === "role" ? "owner" : { owner: true },
    });
    assert.equal(privileged.status, 400);
    assert.deepEqual(await privileged.json(), { error: "registration_privilege_rejected" });
    assert.equal(calls.length, before);
  }

  const created = await post("/auth/passwordless/register", {
    email: "Person@Example.Test",
    captchaToken: "synthetic-captcha-proof",
  });
  assert.equal(created.status, 202);
  assert.deepEqual(await created.json(), neutral);
  const otp = calls.at(-1);
  assert.equal(otp.path, "/auth/v1/otp");
  assert.equal(otp.body.email, "person@example.test");
  assert.equal(otp.body.create_user, true);
  assert.deepEqual(otp.body.data, {});
  assert.equal(otp.body.gotrue_meta_security.captcha_token, "synthetic-captcha-proof");
  assert.equal(otp.redirect, "https://identity.invalid/verified");
  assert.equal(JSON.stringify(otp.body).includes("owner"), false);

  const signIn = await post("/auth/passwordless/email", { email: "person@example.test" });
  assert.equal(signIn.status, 202);
  assert.equal(calls.at(-1).body.create_user, false);

  for (const code of ["user_already_exists", "email_exists", "user_already_registered", "over_email_send_rate_limit"]) {
    otpReply = { code, status: code === "over_email_send_rate_limit" ? 429 : 422 };
    const duplicate = await post("/auth/passwordless/register", { email: "person@example.test" });
    assert.equal(duplicate.status, 202);
    assert.deepEqual(await duplicate.json(), neutral);
    assert.equal(calls.at(-1).body.create_user, true);
  }

  otpReply = { code: "over_request_rate_limit", status: 429 };
  const limited = await post("/auth/passwordless/register", { email: "person@example.test" });
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: "too_many_requests" });

  otpReply = { code: "unexpected_failure", status: 503 };
  const unavailable = await post("/auth/passwordless/register", { email: "person@example.test" });
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: "registration_unavailable" });
});
