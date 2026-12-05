import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

test("the reusable policy review and its helpers are published in the embedded web package", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(manifest.exports["./policy-review"], "./src/IdentityPolicyReview.tsx");
  const packaged = new Set(manifest.files);
  for (const name of ["IdentityPolicyReview.tsx", "policy-receipts.ts", "account-operation-gate.ts",
    "request-generation.ts", "session-continuity.ts"]) {
    const path = "src/" + name;
    assert.ok(packaged.has(path), path);
    await access(new URL("../" + path, import.meta.url));
  }
});
