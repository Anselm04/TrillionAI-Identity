import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build, resolveConfig } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const envName = "VITE_SUPABASE_PUBLISHABLE_KEY";
const config = { root, logLevel: "silent", build: { write: false } };
const legacyFixture = role =>
  `fixture.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.unsigned`;

async function withKey(value, run) {
  const previous = process.env[envName];
  process.env[envName] = value;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete process.env[envName];
    else process.env[envName] = previous;
  }
}

test("the Identity reference Vite build rejects a privileged browser key without exposing it", async () => {
  for (const key of ["sb_secret_synthetic_not_a_key", legacyFixture("service_role"), legacyFixture("supabase_admin")]) {
    await withKey(key, async () => {
      await assert.rejects(build(config), error => {
        assert.equal(error.message, "VITE_SUPABASE_PUBLISHABLE_KEY must not contain a privileged Supabase key.");
        assert.ok(!error.stack.includes(key));
        return true;
      });
      await assert.rejects(resolveConfig(config, "serve"), /must not contain a privileged Supabase key/);
    });
  }
});

test("publishable and legacy anon keys are accepted by the same Vite boundary", async () => {
  for (const key of ["sb_publishable_synthetic_not_a_key", legacyFixture("anon")]) {
    await withKey(key, async () => assert.equal((await resolveConfig(config, "build")).env[envName], key));
  }
});

test("a build never exposes an unknown credential shape as public environment", async () => {
  for (const key of [
    "synthetic-unrecognized-credential-marker", "sb_publishable_", " sb_publishable_fixture",
    legacyFixture("authenticated"), "fixture.invalid.payload",
  ]) {
    await withKey(key, async () => {
      await assert.rejects(build(config), error => {
        assert.equal(error.message, "VITE_SUPABASE_PUBLISHABLE_KEY must use a documented Supabase public key format.");
        assert.ok(!error.stack.includes(key));
        return true;
      });
    });
  }
});
