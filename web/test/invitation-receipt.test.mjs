import assert from "node:assert/strict";
import test from "node:test";
import { acceptedInvitation, issuedInvitation } from "../src/invitation-receipt.ts";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const token = "A".repeat(43);
const expiresAt = "2026-12-15T00:00:00.000Z";

test("a creation success must carry the exact typed receipt before showing any code", () => {
  for (const value of [
    null, true, {}, [], {id, token}, {id, token:"short", expiresAt},
    {id:"not-an-id", token, expiresAt}, {id, token, expiresAt:"2026-12-15"},
  ]) assert.equal(issuedInvitation(value), null);
  assert.deepEqual(issuedInvitation({ id, token, expiresAt, ignored:true }), { id, token, expiresAt });
});

test("agreement to join must name an organisation, not just return a success status", () => {
  for (const value of [null, true, {}, {organisation_id:null}, {organisation_id:"unknown"}, {id}]) {
    assert.equal(acceptedInvitation(value), false);
  }
  assert.equal(acceptedInvitation({ organisation_id:id }), true);
});
