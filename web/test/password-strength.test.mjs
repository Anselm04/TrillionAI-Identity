import assert from "node:assert/strict";
import test from "node:test";
import { estimatePasswordStrength } from "../src/vendor/supabase/password-strength.ts";

test("strength feedback recognizes predictable passwords and long passphrases", async () => {
  const weak = await estimatePasswordStrength("password1234");
  const strong = await estimatePasswordStrength("harbor-echo-sycamore-moonlight-79");
  assert.ok(weak.score <= 1);
  assert.ok(strong.score >= 3);
  assert.ok(strong.label);
  assert.equal(await estimatePasswordStrength(""), null);
  assert.equal(await estimatePasswordStrength("a".repeat(129)), null);
});
