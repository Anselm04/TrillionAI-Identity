import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("policy receipt API uses the active caller and confirms exact actions", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test", APP_URL: "https://app.invalid",
    SUPABASE_URL: "https://supabase.invalid", SUPABASE_PUBLISHABLE_KEY: "offline-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "offline-service-role-key", IDENTITY_RATE_MODE: "local",
    IDENTITY_POLICY_RECEIPTS: "true",
  });
  const uid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const session = "11111111-1111-4111-8111-111111111111";
  const token = "header." + Buffer.from(JSON.stringify({
    sub: uid, session_id: session, aal: "aal1", amr: [],
  })).toString("base64url") + ".fixture";
  const p = { kind: "terms", version: "v1", document_sha256: "a".repeat(64) };
  const notice = { kind: "privacy_notice", version: "v2", document_sha256: "b".repeat(64) };
  const recordedAt = "2026-12-05T05:42:12+00:00";
  const action = { ...p, action: "accept_terms" };
  let catalog = [];
  let writeResult = recordedAt;
  let providerDown = false;
  let sessionActive = true;
  const writes = [];
  const rawFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://supabase.invalid");
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
    const authorization = new Headers(options?.headers).get("authorization");
    switch (url.pathname) {
      case "/auth/v1/user":
        assert.equal(authorization, "Bearer " + token);
        return Response.json({ id: uid, email: "person@identity.invalid", email_confirmed_at: recordedAt });
      case "/rest/v1/rpc/identity_session_active":
        assert.deepEqual(body, { p_user: uid, p_session: session });
        return Response.json(sessionActive);
      case "/rest/v1/identity_global_roles":
        assert.equal(url.searchParams.get("user_id"), "eq." + uid);
        return Response.json([]);
      case "/rest/v1/rpc/identity_list_current_policy_receipts":
        assert.deepEqual(body, { p_user: uid, p_session: session });
        assert.equal(authorization, "Bearer offline-service-role-key");
        assert.ok(options.signal);
        return Response.json(catalog);
      case "/rest/v1/rpc/identity_record_policy_receipt":
        assert.equal(body.p_user, uid);
        assert.equal(body.p_session, session);
        assert.equal(authorization, "Bearer offline-service-role-key");
        assert.ok(options.signal);
        writes.push(body);
        return providerDown ? Response.json({ message: "private database detail" }, { status: 503 }) : Response.json(writeResult);
      default:
        assert.fail("Unexpected fixture path: " + url.pathname);
    }
  };
  t.after(() => { globalThis.fetch = rawFetch; });
  register();
  const { app } = await import("../src/server.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  await once(server, "listening");
  const req = (body, signed = true) => rawFetch("http://127.0.0.1:" + server.address().port + "/account/policy-receipts", {
    method: body ? "POST" : "GET",
    headers: { ...(signed ? { authorization: "Bearer " + token } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body && JSON.stringify(body),
  });
  assert.equal((await req(undefined, false)).status, 401);
  assert.deepEqual(await (await req()).json(), { documents: [] });
  catalog = [{ ...notice, recorded_at: null }, { ...p, recorded_at: recordedAt }];
  const visible = await req();
  assert.equal(visible.headers.get("cache-control"), "no-store");
  assert.deepEqual(await visible.json(), { documents: catalog });
  const expected = catalog;
  catalog = [expected[1], expected[1]];
  assert.equal((await req()).status, 503);
  catalog = null;
  assert.equal((await req()).status, 401);
  assert.equal((await req({ ...action, user_id: uid })).status, 400);
  assert.equal((await req({ ...notice, action: "accept_terms" })).status, 400);
  assert.equal((await req({ ...action, document_sha256: "bad" })).status, 400);
  assert.equal(writes.length, 0);
  assert.deepEqual(await (await req(action)).json(), { ...p, recorded_at: recordedAt });
  assert.deepEqual(writes[0], {
    p_user: uid, p_session: session, p_kind: "terms", p_version: "v1",
    p_digest: p.document_sha256, p_action: "accept_terms",
  });
  assert.equal((await req({ ...notice, action: "acknowledge_privacy_notice" })).status, 200);
  assert.equal(writes[1].p_action, "acknowledge_privacy_notice");
  writeResult = null;
  assert.equal((await req(action)).status, 409);
  writeResult = "unexpected";
  assert.equal((await req(action)).status, 503);
  providerDown = true;
  const outage = await req(action);
  assert.equal(outage.status, 503);
  assert.deepEqual(await outage.json(), { error: "policy_receipt_unconfirmed" });
  sessionActive = false;
  assert.equal((await req(action)).status, 401);
  assert.equal(writes.length, 5);
});
