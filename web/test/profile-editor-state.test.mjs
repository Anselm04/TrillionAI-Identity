import assert from "node:assert/strict";
import test from "node:test";
import { confirmedProfileName, savedProfileName, pendingProfileName } from "../src/profile-editor-state.ts";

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

test("canonical completion is required for loaded and saved profile names", () => {
  const result = { message: "Profile saved", display_name: "Te Awa" };
  for (const status of [undefined, 201, 202, 204, 503]) {
    assert.equal(confirmedProfileName(status, result), null);
  }
  assert.equal(confirmedProfileName(200, result), "Te Awa");
  assert.equal(confirmedProfileName(200, { display_name: "" }), "");
  assert.equal(confirmedProfileName(200, { display_name: null }), null);
});
