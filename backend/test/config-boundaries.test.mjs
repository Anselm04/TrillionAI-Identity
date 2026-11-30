import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const moduleUrl = new URL("../src/config.ts", import.meta.url).href;
const argv = ["--experimental-strip-types", "--input-type=module", "--eval", `await import(${JSON.stringify(moduleUrl)})`];
const baseline = {
  NODE_ENV: "production",
  APP_URL: "https://identity.example.test",
  SUPABASE_URL: "https://auth.example.test",
  SUPABASE_PUBLISHABLE_KEY: "offline-public-key",
  SUPABASE_SERVICE_ROLE_KEY: "offline-service-key",
  IDENTITY_RATE_MODE: "shared",
  IDENTITY_RATE_SECRET: "offline-rate-limit-test-only-secret",
};

function loadConfig(overrides) {
  return spawnSync(process.execPath, argv, {
    cwd: new URL("../", import.meta.url),
    env: { PATH: process.env.PATH, ...baseline, ...overrides },
    encoding: "utf8",
    timeout: 5_000,
  });
}

test("production requires HTTPS and isolated public and privileged keys", () => {
  assert.equal(loadConfig({}).status, 0);
  for (const [settings, expectedError] of [
    [{ APP_URL: "http://identity.example.test" }, /Production web origins must be valid HTTPS URLs/],
    [{ ALLOWED_ORIGINS: "https://valid.example.test,http://insecure.example.test" }, /Production web origins must be valid HTTPS URLs/],
    [{ SUPABASE_URL: "http://auth.example.test" }, /SUPABASE_URL/],
    [{ SUPABASE_SERVICE_ROLE_KEY: baseline.SUPABASE_PUBLISHABLE_KEY }, /Never use a public API key/],
    [{ IDENTITY_RATE_MODE: "local" }, /Production requires shared rate limiting/],
  ]) {
    const result = loadConfig(settings);
    assert.equal(result.status, 1, result.error?.message);
    assert.match(result.stderr, expectedError);
  }
  assert.equal(loadConfig({
    NODE_ENV: "development", APP_URL: "http://localhost:5173", IDENTITY_RATE_MODE: "local",
  }).status, 0);
});
