import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { browserAuthProjectConfig } from "../src/auth-project-config.ts";

test("the pinned browser auth client synchronizes its own project sign-in and sign-out", { timeout: 5000 }, async (t) => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  globalThis.window = {
    localStorage: storage,
    location: new URL("https://identity.example.invalid/"),
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = { visibilityState: "visible" };
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const id = randomUUID();
  const providerUrl = "https://identity-" + id + ".example.invalid";
  const separateUrl = "https://separate-" + id + ".example.invalid";
  const alice = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "first@example.invalid", role: "authenticated" };
  const calls = [];
  function makeClient(projectUrl) {
    const { providerUrl, storageKey } = browserAuthProjectConfig(projectUrl, false);
    return createClient(providerUrl, "synthetic-key", {
      auth: {
        flowType: "pkce", persistSession: true, storageKey,
        detectSessionInUrl: false, autoRefreshToken: false, storage,
      },
      global: { fetch: async input => {
        const url = new URL(input);
        assert.equal(url.origin, projectUrl);
        calls.push(url.pathname);
        if (url.pathname === "/auth/v1/token") {
          return Response.json({
            access_token: "fixture-access", refresh_token: "fixture-refresh",
            expires_in: 3600, token_type: "bearer", user: alice,
          });
        }
        assert.equal(url.pathname, "/auth/v1/logout");
        return new Response(null, { status: 204 });
      } },
    });
  }
  const first = makeClient(providerUrl);
  const anotherTab = makeClient(providerUrl);
  const separate = makeClient(separateUrl);
  t.after(async () => {
    for (const client of [first, anotherTab, separate]) {
      await client.auth.stopAutoRefresh();
      // Close only the provider broadcast channels owned by this fixture.
      client.auth.broadcastChannel?.close();
    }
  });
  let receiveSignIn, receiveSignOut;
  const signedIn = new Promise(resolve => { receiveSignIn = resolve; });
  const signedOut = new Promise(resolve => { receiveSignOut = resolve; });
  const target = anotherTab.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_IN") receiveSignIn(session);
    if (event === "SIGNED_OUT") receiveSignOut(session);
  });
  const separateEvents = [];
  const outside = separate.auth.onAuthStateChange(event => separateEvents.push(event));
  t.after(() => { target.data.subscription.unsubscribe(); outside.data.subscription.unsubscribe(); });
  await Promise.all([first.auth.initialize(), anotherTab.auth.initialize(), separate.auth.initialize()]);

  const result = await first.auth.signInWithPassword({ email: alice.email, password: "synthetic fixture only" });
  assert.equal(result.error, null);
  assert.equal((await signedIn).user.id, alice.id);
  assert.equal((await anotherTab.auth.getSession()).data.session.user.id, alice.id);
  assert.equal((await separate.auth.getSession()).data.session, null);
  assert.equal((await first.auth.signOut({ scope: "local" })).error, null);
  assert.equal(await signedOut, null);
  assert.equal((await anotherTab.auth.getSession()).data.session, null);
  assert.equal(separateEvents.some(name => name === "SIGNED_IN" || name === "SIGNED_OUT"), false);
  assert.deepEqual(calls, ["/auth/v1/token", "/auth/v1/logout"]);
});
