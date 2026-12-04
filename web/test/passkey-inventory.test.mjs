import assert from "node:assert/strict";
import test from "node:test";
import { createPasskeyInventory } from "../src/passkey-inventory.ts";
const user = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const id = "ccccccee-cccc-cccc-cccc-cccccccccccc";
const otherId = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const toSession = id => ({
  user: { id }, access_token: "fixture." + Buffer.from(JSON.stringify({ session_id: id })).toString("base64url") + ".fixture",
});
const expected = toSession(user);
const foreign = toSession(other);
const record = { id, friendly_name: "Phone", created_at: "2026-12-04T00:00:00Z", privateAttribute: "should not be presented" };
function fixture() {
  const state = { active: expected, rows: [record], deleted: [], deleteHook: () => {} };
  const auth = {
    async getSession() { return { data: { session: state.active }, error: null }; },
    passkey: {
      async list() { return { data: state.rows, error: null }; },
      async delete({ passkeyId }) { state.deleted.push(passkeyId); state.deleteHook(); return { data: null, error: null }; },
    },
  };
  return { state, inventory: createPasskeyInventory(auth, expected) };
}
test("passkey inventory displays only bounded same-session fields and does not show data after switching accounts", async () => {
  const { state, inventory } = fixture();
  assert.deepEqual(await inventory.read(() => true), { status: "loaded", rows: [{ id, name: "Phone", createdAt: "2026-12-04T00:00:00Z" }] });
  state.active = foreign;
  assert.deepEqual(await inventory.read(() => true), { status: "changed" });
});
test("removal only submits the selected item from a fresh same-account inventory and confirms provider absence", async () => {
  const { state, inventory } = fixture();
  assert.deepEqual(await inventory.remove(otherId, () => true), { status: "unavailable" });
  assert.deepEqual(state.deleted, []);
  assert.deepEqual(await inventory.remove(id, () => true), { status: "unconfirmed" });
  state.deleteHook = () => { state.rows = []; };
  assert.deepEqual(await inventory.remove(id, () => true), { status: "removed", rows: [] });
  assert.deepEqual(state.deleted, [id, id]);
});
test("a changed session after provider removal never publishes results to the new account", async () => {
  const { state, inventory } = fixture();
  state.deleteHook = () => { state.active = foreign; state.rows = []; };
  assert.deepEqual(await inventory.remove(id, () => true), { status: "changed" });
  assert.deepEqual(state.deleted, [id]);
});
