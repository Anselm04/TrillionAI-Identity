import assert from "node:assert/strict";
import test from "node:test";
import { savedProfileName, pendingProfileName } from "../src/profile-editor-state.ts";

test("only valid saved-profile responses enable editing, including a persisted empty value", () => {
  assert.equal(savedProfileName({ display_name: "Te Awa" }), "Te Awa");
  assert.equal(savedProfileName({ display_name: "" }), "");
  for (const invalid of [null, {}, { display_name: null }, { display_name: 42 }]) {
    assert.equal(savedProfileName(invalid), null);
  }
});
test("profile saving requires a loaded value and an actual normalized change", () => {
  assert.equal(pendingProfileName(null, ""), undefined);
  assert.equal(pendingProfileName("Te Awa", "   Te Awa  "), undefined);
  assert.equal(pendingProfileName("Te Awa", "  Te Moana "), "Te Moana");
  assert.equal(pendingProfileName("Te Awa", ""), "");
  assert.equal(pendingProfileName("", "A".repeat(81)), undefined);
});
