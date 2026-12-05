import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createIdentityPolicyReceipts } from "../src/policy-receipts.ts";

const user = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
const sessionId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const token = (id, suffix) => "header." + Buffer.from(JSON.stringify({ session_id: id })).toString("base64url") + "." + suffix;
const session = { user, access_token: token(sessionId, "original") };
const source = new TextEncoder().encode("Approved document.");
const digest = createHash("sha256").update(source).digest("hex");
const document = { kind: "terms", version: "v2", document_sha256: digest, recorded_at: null };
const recordedAt = "2026-12-05T12:00:00Z";

test("the verified document remains bound to a separate explicit receipt action", async () => {
  const calls = [];
  const receipts = createIdentityPolicyReceipts({
    expectedSession: session,
    currentSession: async () => ({ user, access_token: token(sessionId, "rotated") }),
    loadDocument: async (kind, version) => {
      assert.equal(kind, "terms");
      assert.equal(version, "v2");
      return source.buffer;
    },
    request: async (method, body, expected) => {
      assert.equal(expected, session);
      calls.push([method, body]);
      return method === "GET" ? { documents: [document] } : { ...document, recorded_at: recordedAt };
    },
  });
  const prepared = await receipts.prepare("terms");
  assert.equal(prepared.content, "Approved document.");
  assert.equal(prepared.recordedAt, null);
  assert.equal(calls.length, 1);
  assert.equal(await prepared.record(), recordedAt);
  assert.deepEqual(calls[1], ["POST", { kind: "terms", version: "v2", document_sha256: digest, action: "accept_terms" }]);
});

test("a different document, stale session, or mismatched receipt fails closed", async () => {
  let active = session;
  let approved = false;
  let posts = 0;
  const receipts = createIdentityPolicyReceipts({
    expectedSession: session,
    currentSession: async () => active,
    loadDocument: async () => approved ? source.buffer : new TextEncoder().encode("Different document.").buffer,
    request: async (method) => {
      if (method === "GET") return { documents: [document] };
      posts++;
      return { ...document, version: "v3", recorded_at: recordedAt };
    },
  });
  await assert.rejects(receipts.prepare("terms"), /does not match/);
  approved = true;
  const prepared = await receipts.prepare("terms");
  active = null;
  await assert.rejects(prepared.record(), /session changed/);
  assert.equal(posts, 0);
  active = session;
  await assert.rejects(prepared.record(), /could not be confirmed/);
  assert.equal(posts, 1);
});
