import test from "node:test";
import assert from "node:assert/strict";
import { createIdentityAuth, createPasswordRecovery, passwordSignInMessage } from "../src/identity-auth-client.ts";

test("optional SMS MFA enrolls a phone and submits each real challenge once", async () => {
  const id = "10a93949-13ea-46bf-a422-19df6ce911ef";
  const factorId = "121dcb42-78e1-4ce2-b8f4-044935af3271";
  const challengeId = "3bfcbfc2-ca57-41ae-a044-badcea500cef";
  const user = { id, factors: [{ id: factorId, factor_type: "phone" }] };
  const session = { user, access_token: "header." + Buffer.from(JSON.stringify({ session_id: id })).toString("base64url") + ".fixture" };
  let current = session;
  const calls = [];
  const provider = {
    getSession: async () => ({ data: { session: current } }),
    getUser: async token => { assert.equal(token, session.access_token); return { data: { user } }; },
    mfa: {
      enroll: async input => { calls.push(input); return { data: { id: factorId, type: "phone" } }; },
      challenge: async input => {
        calls.push(input);
        return { data: { id: challengeId, expires_at: Math.floor(Date.now() / 1000) + 30 } };
      },
      verify: async input => { calls.push(input); return { data: {} }; },
    },
  };
  const options = { supabase: { auth: provider }, verificationUrl: "https://product.example/verified", recoveryUrl: "https://product.example/reset" };
  await assert.rejects(createIdentityAuth(options).mfa.enrollSms(session, "+15551234567"), /unavailable/);
  const { mfa } = createIdentityAuth({ ...options, enableSmsMfa: true });
  assert.equal(await mfa.enrollSms(session, " +15551234567 "), factorId);
  const confirm = await mfa.requestSmsChallenge(session, factorId);
  await confirm(" 123456 ");
  await assert.rejects(confirm("123456"), /new SMS challenge/);
  const stale = await mfa.requestSmsChallenge(session, factorId);
  current = null;
  await assert.rejects(stale("123456"), /session changed/);
  assert.deepEqual(calls, [
    { factorType: "phone", phone: "+15551234567" }, { factorId, channel: "sms" },
    { factorId, challengeId, code: "123456" }, { factorId, channel: "sms" },
  ]);
});

test("the embeddable client delegates auth to the product client and uses product callbacks", async () => {
  const calls = [];
  const provider = {};
  for (const name of ["signInWithPassword", "signUp", "resetPasswordForEmail", "resend", "getSession", "onAuthStateChange", "signOut"]) {
    provider[name] = function (...args) {
      assert.equal(this, provider);
      calls.push([name, ...args]);
      return { data: name, error: null };
    };
  }
  const verificationUrl = "https://product.example/verified";
  const recoveryUrl = "https://product.example/reset";
  const client = createIdentityAuth({ supabase: { auth: provider }, verificationUrl, recoveryUrl });
  const email = "user@example.com";
  const password = " password with spaces ";
  const onSession = () => {};
  assert.equal((await client.signIn(" " + email, password)).data, "signInWithPassword");
  await client.signUp(email, password);
  await client.requestRecovery(email);
  await client.resendVerification(email);
  await client.getSession();
  client.onAuthStateChange(onSession);
  await client.signOut();
  assert.deepEqual(calls, [
    ["signInWithPassword", { email, password }],
    ["signUp", { email, password, options: { emailRedirectTo: verificationUrl } }],
    ["resetPasswordForEmail", email, { redirectTo: recoveryUrl }],
    ["resend", { type: "signup", email, options: { emailRedirectTo: verificationUrl } }],
    ["getSession"],
    ["onAuthStateChange", onSession],
    ["signOut"],
  ]);
});

test("recovery rejects a different session and permits retrying revocation without changing the password twice", async () => {
  const user = { id: "10a93949-13ea-46bf-a422-19df6ce911ef" };
  const session = id => ({ user, access_token: "header." + Buffer.from(JSON.stringify({ session_id: id })).toString("base64url") + ".signature" });
  const initial = session("e652e70c-d543-4222-a4fd-c68869ed6150");
  let current = session("6c511ff5-8c23-4fcc-94a2-0c8f4dc649f0");
  let updates = 0;
  let revocations = 0;
  const recovery = createPasswordRecovery({ auth: {
    getSession: async () => ({ data: { session: current }, error: null }),
    updateUser: async ({ password }) => {
      assert.equal(password, "a valid recovery password");
      updates++;
      return { error: null };
    },
    signOut: async ({ scope }) => {
      assert.equal(scope, "global");
      revocations++;
      return { error: revocations === 1 ? Error("provider unavailable") : null };
    },
  } }, initial);

  const password = "a valid recovery password";
  await assert.rejects(recovery.updatePassword(password, password), /session changed/);
  assert.equal(updates, 0);
  current = initial;
  await recovery.updatePassword(password, password);
  await assert.rejects(recovery.revokeSessions(), /Retry sign out/);
  await recovery.revokeSessions();
  assert.equal(updates, 1);
  assert.equal(revocations, 2);
});

test("password sign-in UI does not expose account-specific provider errors", () => {
  const unknown = passwordSignInMessage({ status: 400, message: "No such account" });
  assert.equal(unknown, passwordSignInMessage({ status: 403, message: "Email unconfirmed" }));
  assert.equal(unknown, passwordSignInMessage({ status: 401, message: "Wrong password" }));
  assert.match(passwordSignInMessage({ status: 429, message: "private detail" }), /Too many sign-in attempts/);
  assert.match(passwordSignInMessage({ status: 503, message: "private detail" }), /temporarily unavailable/);
});

test("authenticator removal delegates to Supabase and propagates its error", async () => {
  const calls = [];
  const factorId = "121dcb42-78e1-4ce2-b8f4-044935af3271";
  const denial = Error("AAL2 required");
  const mfa = {
    async unenroll(params) {
      assert.equal(this, mfa);
      calls.push(params);
      if (calls.length === 1) return { error: denial, data: null };
      return { error: null, data: { id: factorId } };
    },
  };
  const client = createIdentityAuth({
    supabase: { auth: { mfa } },
    verificationUrl: "https://product.example/verified",
    recoveryUrl: "https://product.example/reset",
  });

  await assert.rejects(client.mfa.unenrollFactor(factorId), error => error === denial);
  assert.deepEqual(await client.mfa.unenrollFactor(factorId), { id: factorId });
  assert.deepEqual(calls, [{ factorId }, { factorId }]);
});

test("phone verification delegates a signed-in phone change to Supabase", async () => {
  const user = { id: "10a93949-13ea-46bf-a422-19df6ce911ef" };
  const session = id => ({ user, access_token: "header." + Buffer.from(JSON.stringify({ session_id: id })).toString("base64url") + ".signature" });
  const initial = session("e652e70c-d543-4222-a4fd-c68869ed6150");
  let current = null;
  const calls = [];
  const auth = createIdentityAuth({ supabase: { auth: {
    getSession: async () => ({ data: { session: current }, error: null }),
    updateUser: async input => { calls.push(input); return { error: null }; },
    verifyOtp: async input => { calls.push(input); return { data: { user: null, session: null }, error: null }; },
  } }, verificationUrl: "https://product.example/verified", recoveryUrl: "https://product.example/reset" });

  await assert.rejects(auth.requestPhoneVerification("5551234567"), /country code/);
  await assert.rejects(auth.requestPhoneVerification("+15551234567"), /Sign in/);
  assert.deepEqual(calls, []);

  current = initial;
  const confirm = await auth.requestPhoneVerification(" +15551234567 ");
  await assert.rejects(confirm("not a code"), /SMS verification/);
  current = session("6c511ff5-8c23-4fcc-94a2-0c8f4dc649f0");
  await assert.rejects(confirm("012345"), /session changed/);
  assert.deepEqual(calls, [{ phone: "+15551234567" }]);

  current = initial;
  await confirm(" 012345 ");
  assert.deepEqual(calls, [
    { phone: "+15551234567" },
    { phone: "+15551234567", token: "012345", type: "phone_change" },
  ]);
});

test("phone confirmation binds provider proof to the intended account and number", async () => {
  const user = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", phone: "15550000000" };
  const session = (subject, sid) => ({ user: subject, access_token: "hdr." +
    Buffer.from(JSON.stringify({ session_id: sid })).toString("base64url") + ".sig" });
  const start = session(user, "e652e70c-d543-4222-a4fd-c68869ed6150");
  const other = session({ ...user, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }, "6c511ff5-8c23-4fcc-94a2-0c8f4dc649f0");
  const confirmedUser = { ...user, phone: "15551234567", phone_confirmed_at: "2026-01-01T00:00:00Z" };
  const confirmedSession = session(confirmedUser, "ebd351a4-127b-409c-b7f5-cfc630e5076d");
  let current = start;
  let mode = "stale-request";
  let calls = 0;
  let settle;
  const sdk = createIdentityAuth({ supabase: { auth: {
    getSession: async () => ({ data: { session: current }, error: null }),
    updateUser: async () => {
      if (mode === "stale-request") current = other;
      return { error: null };
    },
    verifyOtp: async () => {
      calls++;
      if (mode === "wrong-contact") return { data: { user, session: start }, error: null };
      await new Promise(resolve => { settle = resolve; });
      current = confirmedSession;
      return { data: { user: confirmedUser, session: confirmedSession }, error: null };
    },
  } }, verificationUrl: "https://product.example/verified", recoveryUrl: "https://product.example/reset" });
  await assert.rejects(sdk.requestPhoneVerification("+15551234567"), /session changed/);
  assert.equal(calls, 0);
  current = start;
  mode = "wrong-contact";
  const rejected = await sdk.requestPhoneVerification("+15551234567");
  await assert.rejects(rejected("012345"), /not confirmed/);

  mode = "valid";
  const confirm = await sdk.requestPhoneVerification("+15551234567");
  const inFlight = confirm("012345");
  await assert.rejects(confirm("012345"), /in progress/);
  assert.equal(calls, 2);
  settle();
  assert.equal((await inFlight).data.user.phone, "15551234567");
  await assert.rejects(confirm("012345"), /already completed/);
  assert.equal(calls, 2);
});

test("phone signup and sign-in use the provider's SMS and password flows", async () => {
  const calls = [];
  const provider = {};
  for (const method of ["signUp", "signInWithPassword", "signInWithOtp", "verifyOtp"]) {
    provider[method] = input => { calls.push([method, input]); return { error: null }; };
  }
  const client = createIdentityAuth({
    supabase: { auth: provider },
    verificationUrl: "https://product.example/verified",
    recoveryUrl: "https://product.example/reset",
  });
  const phone = "+15551234567";
  const password = " password remains exact ";
  await client.signUpWithPhone(" " + phone, password);
  await client.signInWithPhone(phone, password);
  await client.requestSmsSignIn(phone);
  await client.verifySmsCode(phone, " 012345 ");
  assert.deepEqual(calls, [
    ["signUp", { phone, password, options: { channel: "sms" } }],
    ["signInWithPassword", { phone, password }],
    ["signInWithOtp", { phone, options: { channel: "sms", shouldCreateUser: false } }],
    ["verifyOtp", { phone, token: "012345", type: "sms" }],
  ]);
});

test("SAML initiation uses only the configured provider and callback", async () => {
  const providerId = "10a93949-13ea-46bf-a422-19df6ce911ef";
  const redirectTo = "https://product.example/sso/callback";
  const outcome = { data: { url: "https://idp.example/login" }, error: null };
  const calls = [];
  const options = {
    supabase: { auth: { signInWithSSO: async request => {
      calls.push(request);
      return outcome;
    } } },
    verificationUrl: "https://product.example/verified",
    recoveryUrl: "https://product.example/reset",
  };

  await assert.rejects(async () => createIdentityAuth(options).signInWithSaml(), /not configured/);
  for (const invalid of ["http://product.example/callback", "https://product.example/callback?next=https://other.example", "https://product.example/*", "https://user@product.example/callback", "//product.example/callback"]) {
    assert.throws(() => createIdentityAuth({ ...options, saml: { providerId, redirectTo: invalid } }), /HTTPS/);
  }
  assert.throws(() => createIdentityAuth({ ...options, saml: { providerId: "invalid", redirectTo } }), /provider ID/);
  assert.deepEqual(calls, []);

  const saml = { providerId, redirectTo };
  const auth = createIdentityAuth({ ...options, saml });
  saml.redirectTo = "https://other.example/callback";
  assert.equal(await auth.signInWithSaml(), outcome);
  assert.deepEqual(calls, [{ providerId, options: { redirectTo } }]);
});

test("social sign-in delegates only enabled providers with the exact callback", async () => {
  const calls = [];
  const outcome = { data: { url: "https://identity.example/auth/v1/authorize" }, error: null };
  const options = {
    supabase: { auth: { signInWithOAuth: async input => {
      calls.push(input);
      return outcome;
    } } },
    verificationUrl: "https://product.example/verified",
    recoveryUrl: "https://product.example/reset",
  };
  const redirectTo = "https://product.example/social/callback";
  assert.throws(() => createIdentityAuth({ ...options, social: { providers: ["unknown"], redirectTo } }), /Unsupported/);
  assert.throws(() => createIdentityAuth({ ...options, social: { providers: ["google"], redirectTo: "//other.example/callback" } }), /HTTPS/);
  await assert.rejects(createIdentityAuth(options).signInWithSocial("google"), /not configured/);
  const providers = ["google", "apple"];
  const client = createIdentityAuth({ ...options, social: { providers, redirectTo } });
  providers.push("facebook");
  await assert.rejects(client.signInWithSocial("facebook"), /not configured/);
  assert.equal(await client.signInWithSocial("google"), outcome);
  assert.equal(await client.signInWithSocial("apple"), outcome);
  assert.deepEqual(calls, ["google", "apple"].map(provider => ({
    provider, options: { redirectTo, skipBrowserRedirect: true },
  })));
});

test("email change delegates only the normalized address and exact callback, and remains pending", async () => {
  const user = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "current@example.test" };
  const active = { user, access_token: "hdr." + Buffer.from(JSON.stringify({
    session_id: "e652e70c-d543-4222-a4fd-c68869ed6150",
  })).toString("base64url") + ".sig" };
  const calls = [];
  const provider = {
    getSession: async () => ({ data: { session: active }, error: null }),
    updateUser: async (...args) => { calls.push(args); return { data: { user }, error: null }; },
  };
  const verificationUrl = "https://product.example/verified";
  const client = createIdentityAuth({ supabase: { auth: provider }, verificationUrl, recoveryUrl: "https://product.example/reset" });
  for (const invalid of ["a@x", "bad space@example.test", "CURRENT@example.test", "a".repeat(250) + "@x.test"]) {
    await assert.rejects(client.requestEmailChange(invalid, active), /valid|different/i);
  }
  const invalidCallback = createIdentityAuth({ supabase: { auth: provider },
    verificationUrl: verificationUrl + "?other=route", recoveryUrl: "https://product.example/reset" });
  await assert.rejects(invalidCallback.requestEmailChange("next@example.test", active), /exact HTTPS/);
  assert.equal(calls.length, 0);
  assert.deepEqual(await client.requestEmailChange("  next@example.test  ", active), { pending: true });
  assert.deepEqual(calls, [[{ email: "next@example.test" }, { emailRedirectTo: verificationUrl }]]);
  assert.equal(user.email, "current@example.test");
});

test("email change checks session continuity, redacts provider failures and refuses unexpected completion", async () => {
  const user = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "current@example.test" };
  const session = id => ({ user, access_token: "hdr." + Buffer.from(JSON.stringify({ session_id: id })).toString("base64url") + ".sig" });
  const active = session("e652e70c-d543-4222-a4fd-c68869ed6150");
  const other = session("6c511ff5-8c23-4fcc-94a2-0c8f4dc649f0");
  let current = other;
  let outcome = "stale";
  let writes = 0;
  const client = createIdentityAuth({ supabase: { auth: {
    getSession: async () => ({ data: { session: current }, error: null }),
    updateUser: async () => {
      writes++;
      if (outcome === "stale") current = other;
      if (outcome === "error") throw Error("private provider diagnosis");
      return { data: { user: { ...user, email: outcome === "unexpected" ? "next@example.test" : user.email } }, error: null };
    },
  } }, verificationUrl: "https://product.example/verified", recoveryUrl: "https://product.example/reset" });
  await assert.rejects(client.requestEmailChange("next@example.test", active), /session changed/);
  assert.equal(writes, 0);
  current = active;
  await assert.rejects(client.requestEmailChange("next@example.test", active), /session changed/);
  assert.equal(writes, 1);
  current = active;
  outcome = "error";
  await assert.rejects(client.requestEmailChange("next@example.test", active),
    { message: "Could not request the email change. Please retry." });
  current = active;
  outcome = "unexpected";
  await assert.rejects(client.requestEmailChange("next@example.test", active), /pending confirmation/);
});

test("host CAPTCHA proofs are fresh, scoped and required before a configured provider call", async () => {
  const actions = [];
  const calls = [];
  let session = null;
  let badProof = false;
  let switchSession = false;
  const auth = { getSession: async () => ({ data: { session }, error: null }) };
  for (const method of ["signInWithPassword", "signUp", "resetPasswordForEmail", "resend", "signInWithOtp", "signInWithSSO"]) {
    auth[method] = (...args) => { calls.push(args); return { error: null }; };
  }
  const client = createIdentityAuth({
    supabase: { auth },
    verificationUrl: "https://product.example/verified",
    recoveryUrl: "https://product.example/reset",
    saml: { providerId: "10a93949-13ea-46bf-a422-19df6ce911ef", redirectTo: "https://product.example/sso" },
    requestCaptcha: async action => {
      actions.push(action);
      if (switchSession) session = { user: { id: "other-user" } };
      return badProof ? "  " : `opaque-${actions.length}`;
    },
  });
  const address = "candidate@example.test";
  await client.signIn(address, "fixture");
  await client.signUp(address, "fixture");
  await client.signInWithPhone("+15551234567", "fixture");
  await client.signUpWithPhone("+15551234567", "fixture");
  await client.requestSmsSignIn("+15551234567");
  await client.resendVerification(address);
  await client.requestRecovery(address);
  await client.signInWithSaml();
  assert.deepEqual(actions, ["sign-in", "sign-up", "sign-in", "sign-up", "sms-code",
    "resend-verification", "password-recovery", "saml"]);
  assert.deepEqual(calls.map(([payload, options]) => (options ?? payload.options).captchaToken),
    actions.map((_, index) => `opaque-${index + 1}`));
  badProof = true;
  await assert.rejects(() => client.signIn(address, "fixture"), /security challenge/);
  badProof = false;
  switchSession = true;
  await assert.rejects(() => client.signIn(address, "fixture"), /session changed/);
  assert.equal(calls.length, 8);
});

test("manual social linking requires opt-in, account continuity and verified MFA", async () => {
  const identity = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
  const session = {
    user: identity,
    access_token: "header." + Buffer.from(JSON.stringify({
      session_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    })).toString("base64url") + ".signature",
  };
  let current = session;
  let aal = "aal1";
  let rotateDuringRequest = false;
  const calls = [];
  const auth = {
    getSession: async () => ({ data: { session: current }, error: null }),
    mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: aal }, error: null }) },
    linkIdentity: async input => {
      calls.push(input);
      if (rotateDuringRequest) current = null;
      return { data: { provider: "google", url: "https://accounts.example.test/authorize" }, error: null };
    },
  };
  const options = {
    supabase: { auth },
    verificationUrl: "https://product.example/verified",
    recoveryUrl: "https://product.example/reset",
    social: { providers: ["google"], redirectTo: "https://product.example/sign-in/callback" },
  };
  await assert.rejects(() => createIdentityAuth(options).startSocialAccountLink("google", session), /unavailable/);
  const client = createIdentityAuth({ ...options, accountLinkUrl: "https://product.example/link/callback" });
  await assert.rejects(() => client.startSocialAccountLink("apple", session), /unavailable/);
  await assert.rejects(() => client.startSocialAccountLink("google", session), /two-step/);
  assert.equal(calls.length, 0);
  aal = "aal2";
  assert.deepEqual(await client.startSocialAccountLink("google", session),
    { url: "https://accounts.example.test/authorize", accountId: identity.id });
  assert.deepEqual(calls[0], { provider: "google",
    options: { redirectTo: "https://product.example/link/callback", skipBrowserRedirect: true } });
  rotateDuringRequest = true;
  await assert.rejects(() => client.startSocialAccountLink("google", session), /session changed/);
});

test("prepared social linking confirms only the configured callback, active account, and selected provider", async () => {
  const accountId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const otherId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const sessionId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const identityId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const token = "header." + Buffer.from(JSON.stringify({ session_id: sessionId })).toString("base64url") + ".fixture";
  const session = { user: { id: accountId }, access_token: token };
  const other = { ...session, user: { id: otherId } };
  const callback = "https://product.example/link/callback";
  const returned = callback + "?code=fixture";
  let current = session;
  let user = { id: accountId, identities: [] };
  let reads = 0;
  let launches = 0;
  let switchDuringRead = false;
  const auth = {
    getSession: async () => ({ data: { session: current } }),
    getUser: async access => {
      assert.equal(access, token);
      reads++;
      if (switchDuringRead) current = other;
      return { data: { user } };
    },
    mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal2" } }) },
    linkIdentity: async ({ provider }) => {
      launches++;
      return { data: { provider, url: "https://accounts.example.test/authorize" } };
    },
  };
  const options = { supabase: { auth }, verificationUrl: "https://product.example/verified",
    recoveryUrl: "https://product.example/reset",
    social: { providers: ["google"], redirectTo: "https://product.example/sign-in" } };
  const client = createIdentityAuth({ ...options, accountLinkUrl: callback });
  await assert.rejects(() => createIdentityAuth({ ...options, accountLinkUrl: options.social.redirectTo })
    .prepareSocialAccountLink("google", session), /dedicated/);
  assert.equal(reads, 0);
  const prepared = await client.prepareSocialAccountLink("google", session);
  assert.equal(launches, 1);
  assert.equal(prepared.url, "https://accounts.example.test/authorize");
  const attempt = JSON.parse(JSON.stringify(prepared.attempt));
  assert.deepEqual(Object.keys(attempt).sort(), ["accountId", "expiresAt", "provider"]);
  assert.equal(attempt.accountId, accountId);
  assert.equal(attempt.provider, "google");

  for (const wrong of ["https://another.example/link/callback?code=fixture", callback + "?code=fixture&code=extra",
      callback + "?error=not_completed", callback + "?code=fixture#not_expected"]) {
    await assert.rejects(() => client.confirmSocialAccountLink(wrong, attempt, session), /verify account linking/);
  }
  await assert.rejects(() => client.confirmSocialAccountLink(returned, { ...attempt, expiresAt: 0 }, session), /verify/);
  await assert.rejects(() => client.confirmSocialAccountLink(returned, attempt, other), /verify/);
  assert.equal(reads, 1);

  // A host should only call this after Supabase validates its PKCE callback.
  await assert.rejects(() => client.confirmSocialAccountLink(returned, attempt, session), /verify/);
  user = { id: accountId, identities: [{ user_id: accountId, provider: "apple", identity_id: identityId }] };
  await assert.rejects(() => client.confirmSocialAccountLink(returned, attempt, session), /verify/);
  user = { id: accountId, identities: [{ user_id: accountId, provider: "google", identity_id: identityId }] };
  assert.deepEqual(await client.confirmSocialAccountLink(returned, attempt, session), { linked: true });
  await assert.rejects(() => client.prepareSocialAccountLink("google", session), /already connected/);
  assert.equal(launches, 1);
  user = { ...user, id: otherId };
  await assert.rejects(() => client.confirmSocialAccountLink(returned, attempt, session), /connected accounts/);
  user = { ...user, id: accountId };
  switchDuringRead = true;
  await assert.rejects(() => client.confirmSocialAccountLink(returned, attempt, session), /session changed/);
});
