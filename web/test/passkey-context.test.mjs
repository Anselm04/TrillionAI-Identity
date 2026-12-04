import assert from "node:assert/strict";
import test from "node:test";
import { createPasskeyEnrollment, passkeyBrowserEnabled } from "../src/passkey-context.ts";

const origin = "https://accounts.example.invalid";
const browser = { origin, isSecureContext: true, hasPublicKeyCredential: true, hasCredentialCreate: true, hasCredentialGet: true };
test("embedded passkeys require explicit exact origin and secure credential capability", () => {
  assert.equal(passkeyBrowserEnabled(origin, browser), true);
  for (const configured of [undefined, "", "https://example.invalid", origin + "/", origin + "?test=1", origin + "#", "https://accounts.example.invalid:443"]) {
    assert.equal(passkeyBrowserEnabled(configured, browser), false);
  }
  for (const field of ["isSecureContext", "hasPublicKeyCredential", "hasCredentialCreate", "hasCredentialGet"]) {
    assert.equal(passkeyBrowserEnabled(origin, { ...browser, [field]: false }), false);
  }
  for (const current of ["http://accounts.example.invalid", "https://user@accounts.example.invalid", "https://*.example.invalid"]) {
    assert.equal(passkeyBrowserEnabled(current, { ...browser, origin: current }), false);
  }
  const testSite = "http://localhost:38445";
  assert.equal(passkeyBrowserEnabled(testSite, { ...browser, origin: testSite }), true);
});

const alice = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const bob = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const initial = "11111111-1111-1111-1111-111111111111";
const newer = "22222222-2222-2222-2222-222222222222";
const snapshot = (id, sessionId, nonce = 1) => ({
  user: { id }, access_token: "fixture." + Buffer.from(JSON.stringify({ session_id: sessionId, nonce })).toString("base64url") + ".fixture",
});
const session = snapshot(alice, initial);
const rotation = snapshot(alice, initial, 2);
const switchAccount = snapshot(bob, newer);

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test("passkey enrollment skips stale or cancelled attempts before asking the provider", async () => {
  const controller = new AbortController();
  let calls = 0;
  const enroll = createPasskeyEnrollment({
    async getSession() { calls++; return { data: { session: switchAccount }, error: null }; },
    async registerPasskey() { assert.fail("must not register"); },
  });
  assert.equal(await enroll(session, controller.signal, () => false), "session-changed");
  assert.equal(calls, 0);
  assert.equal(await enroll(session, controller.signal, () => true), "session-changed");
  controller.abort();
  assert.equal(await enroll(session, controller.signal, () => true), "cancelled");
  assert.equal(calls, 1);
});

test("passkey enrollment rejects overlaps and does not report late success on a different login", async () => {
  let active = session;
  const first = deferred(), started = deferred();
  const controller = new AbortController();
  const enroll = createPasskeyEnrollment({
    async getSession() { return { data: { session: active }, error: null }; },
    async registerPasskey({ options }) { assert.equal(options.signal, controller.signal); started.resolve(); return first.promise; },
  });
  const pending = enroll(session, controller.signal, () => true);
  await started.promise;
  assert.equal(await enroll(session, controller.signal, () => true), "busy");
  active = switchAccount;
  first.resolve({ data: { id: "test-key" }, error: null });
  assert.equal(await pending, "session-changed");
});

test("passkey enrollment permits same-session rotation and does not expose provider messages", async () => {
  const signal = new AbortController().signal;
  let reply = { data: { id: "test-key" }, error: null };
  const enroll = createPasskeyEnrollment({
    async getSession() { return { data: { session: rotation }, error: null }; },
    async registerPasskey() { return reply; },
  });
  assert.equal(await enroll(session, signal, () => true), "added");
  reply = { data: null, error: { message: "synthetic private upstream detail" } };
  assert.equal(await enroll(session, signal, () => true), "unavailable");
});

test("an abort after provider enrollment returns unconfirmed rather than no enrollment", async () => {
  const controller = new AbortController();
  const enroll = createPasskeyEnrollment({
    async getSession() { return { data: { session }, error: null }; },
    async registerPasskey() { controller.abort(); return { data: { id: "test-key" }, error: null }; },
  });
  assert.equal(await enroll(session, controller.signal, () => true), "unconfirmed");
});

test("passkey sign-in never replaces an existing observed session and uses the caller's cancellation", async () => {
  const { signInWithConfiguredPasskey } = await import("../src/passkey-context.ts");
  const controller = new AbortController();
  let existing = session;
  let calls = 0;
  const auth = {
    async getSession() { return { data: { session: existing }, error: null }; },
    async signInWithPasskey({ options }) {
      calls++;
      assert.equal(options.signal, controller.signal);
      return { data: { session }, error: null };
    },
  };
  assert.equal(await signInWithConfiguredPasskey(auth, controller.signal), "unavailable");
  assert.equal(calls, 0);
  existing = null;
  assert.equal(await signInWithConfiguredPasskey(auth, controller.signal), "signed-in");
  controller.abort();
  assert.equal(await signInWithConfiguredPasskey(auth, controller.signal), "cancelled");
  assert.equal(calls, 1);
});

test("passkey sign-in keeps rate guidance but never exposes provider details", async () => {
  const { signInWithConfiguredPasskey } = await import("../src/passkey-context.ts");
  const signal = new AbortController().signal;
  let status = 429;
  const auth = {
    async getSession() { return { data: { session: null }, error: null }; },
    async signInWithPasskey() { return { data: null, error: { status, message: "internal fixture detail" } }; },
  };
  assert.equal(await signInWithConfiguredPasskey(auth, signal), "try-later");
  status = 400;
  assert.equal(await signInWithConfiguredPasskey(auth, signal), "unavailable");
});
