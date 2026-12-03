import test from "node:test";
import assert from "node:assert/strict";
import { createIdentityAuth } from "../src/identity-auth-client.ts";

const userId = "10a93949-13ea-46bf-a422-19df6ce911ef";
const secondUser = "9e17bcc0-1f8c-4de7-baf2-389722e94d44";
const firstSessionId = "e652e70c-d543-4222-a4fd-c68869ed6150";
const secondSessionId = "6c511ff5-8c23-4fcc-94a2-0c8f4dc649f0";
const session = (id = firstSessionId, uid = userId, count = 0) => ({
  user: { id: uid, app_metadata: { providers: ["facebook"] } },
  access_token: "header." + Buffer.from(JSON.stringify({session_id:id, count})).toString("base64url") + ".signature",
});
const identity = (provider, uid = userId) => ({
  provider, user_id: uid, id: "private account ID", identity_data: { email: "private@example.invalid" },
});
function fixture(identities = []) {
  const initial = session();
  let current = initial;
  let read = async () => ({data:{user:{id:userId,identities}}, error:null});
  const calls = [];
  const auth = {
    getSession: async () => ({data:{session:current}, error:null}),
    getUser: async token => { calls.push(token); return read(); },
  };
  const client = createIdentityAuth({supabase:{auth},
    verificationUrl:"https://product.example/verified", recoveryUrl:"https://product.example/reset"});
  return { client, initial, calls, changeSession: s => { current = s; }, changeProvider: f => { read = f; } };
}

test("reads provider-linked methods with the captured credential and returns only fixed labels", async () => {
  const f = fixture([identity("apple"),identity("email"),identity("google"),identity("apple"),identity("private-provider")]);
  assert.deepEqual(await f.client.listConnectedAccounts(f.initial), ["email","google","apple","other"]);
  assert.deepEqual(f.calls, [f.initial.access_token]);
});

test("an authoritative empty list is distinct from missing, foreign or malformed records", async () => {
  assert.deepEqual(await fixture().client.listConnectedAccounts(), []);
  for (const rows of [null, {}, [null], [identity("")], [identity("google",secondUser)], Array(65).fill(identity("google"))]) {
    await assert.rejects(fixture(rows).client.listConnectedAccounts(), /Could not verify connected accounts/);
  }
});

test("does not fetch without a matching provider session", async () => {
  const f = fixture([identity("google")]);
  f.changeSession(session(secondSessionId));
  await assert.rejects(f.client.listConnectedAccounts(f.initial), /session changed/);
  assert.deepEqual(f.calls, []);
  f.changeSession(null);
  await assert.rejects(f.client.listConnectedAccounts(), /session changed/);
  assert.deepEqual(f.calls, []);
});

test("discards results after a session switch but permits normal token rotation", async () => {
  const f = fixture();
  f.changeProvider(async () => {
    f.changeSession(session(firstSessionId,userId,2));
    return {data:{user:{id:userId,identities:[identity("google")]}},error:null};
  });
  assert.deepEqual(await f.client.listConnectedAccounts(f.initial), ["google"]);
  f.changeProvider(async () => {
    f.changeSession(session(secondSessionId));
    return {data:{user:{id:userId,identities:[identity("google")]}},error:null};
  });
  await assert.rejects(f.client.listConnectedAccounts(f.initial), /session changed/);
});

test("provider errors and a returned foreign user are unavailable without exposing details", async () => {
  const f = fixture();
  f.changeProvider(async () => ({data:{user:{id:secondUser,identities:[]}},error:null}));
  await assert.rejects(f.client.listConnectedAccounts(), {message:"Could not verify connected accounts."});
  f.changeProvider(async () => { throw Error("provider detail"); });
  await assert.rejects(f.client.listConnectedAccounts(), {message:"Could not verify connected accounts."});
});
