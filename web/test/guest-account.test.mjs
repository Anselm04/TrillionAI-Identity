import test from "node:test";
import assert from "node:assert/strict";
import { createGuestEnabledSupabaseClient, createIdentityAuth } from "../src/identity-auth-client.ts";

const guest = {
  id: "10a93949-13ea-46bf-a422-19df6ce911ef", is_anonymous: true,
  aud: "authenticated", app_metadata: {}, user_metadata: {},
};
const guestToken = "header." + Buffer.from(JSON.stringify({
  session_id: "e652e70c-d543-4222-a4fd-c68869ed6150",
})).toString("base64url") + ".signature";
const verificationUrl = "https://product.example/verified";
const password = "a valid guest password";

function fixture() {
  const calls = [];
  let user = guest;
  const supabase = createGuestEnabledSupabaseClient("https://identity.example", "public-key", {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      const data = request.body ? await request.json() : undefined;
      calls.push([request.method, url.pathname]);
      if (url.pathname === "/auth/v1/signup") {
        assert.equal(data.gotrue_meta_security.captcha_token, "host-proof");
        assert.equal(data.email, undefined);
        return Response.json({ access_token: guestToken, refresh_token: "fixture", expires_in: 3600, user: guest });
      }
      assert.equal(url.pathname, "/auth/v1/user");
      assert.equal(request.headers.get("authorization"), `Bearer ${guestToken}`);
      if (request.method === "PUT") {
        assert.equal(data.email, "guest@example.com");
        assert.equal(data.password, password);
        assert.equal(data.code_challenge_method, "s256");
        assert.equal(url.searchParams.get("redirect_to"), verificationUrl);
      }
      return Response.json(user);
    } },
  });
  const options = { supabase, verificationUrl, recoveryUrl: "https://product.example/recovery",
    requestCaptcha: action => { assert.equal(action, "sign-up"); return "host-proof"; } };
  return { supabase, options, calls, setUser: value => { user = value; } };
}

test("guest signup is opt-in and verified conversion stays pending on the same provider account", async () => {
  const { options, calls, supabase } = fixture();
  await assert.rejects(createIdentityAuth(options).signInAsGuest(), /unavailable/);
  assert.deepEqual(calls, []);
  const client = createIdentityAuth({ ...options, enableGuestAccounts: true });
  const session = await client.signInAsGuest();
  assert.equal(session.user.id, guest.id);
  await assert.rejects(client.signInAsGuest(), /Sign out/);
  await assert.rejects(client.requestGuestConversion(session, "guest@example.com", password, "changed"));
  const unarmed = await supabase.auth.updateUser({ email: "guest@example.com", password }, { emailRedirectTo: verificationUrl });
  assert.equal(unarmed.error?.status, 403);
  const receipt = await client.requestGuestConversion(session, " guest@example.com ", password, password);
  assert.deepEqual(receipt, { pending: true });
  assert.deepEqual(calls, [["POST", "/auth/v1/signup"], ["GET", "/auth/v1/user"], ["PUT", "/auth/v1/user"]]);
});

test("guest conversion refuses a provider response for a different account before dispatching a write", async () => {
  const { options, calls, setUser } = fixture();
  const client = createIdentityAuth({ ...options, enableGuestAccounts: true });
  const session = await client.signInAsGuest();
  setUser({ ...guest, id: "121dcb42-78e1-4ce2-b8f4-044935af3271" });
  await assert.rejects(client.requestGuestConversion(session, "guest@example.com", password, password), /could not be verified/);
  assert.deepEqual(calls, [["POST", "/auth/v1/signup"], ["GET", "/auth/v1/user"]]);
});
