import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const moduleUrl = new URL("../src/config.ts", import.meta.url).href;
const argv = ["--import", "tsx", "--input-type=module", "--eval", `const { config } = await import(${JSON.stringify(moduleUrl)}); console.log(JSON.stringify({ provider: config.SUPABASE_URL, origins: config.ALLOWED_ORIGINS, ownerSuspension: config.IDENTITY_OWNER_CUSTOMER_SUSPENSION, denialSignal: config.IDENTITY_LOGIN_DENIAL_SIGNAL, privilegedNetworks: Boolean(config.IDENTITY_PRIVILEGED_NETWORKS) }))`];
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


test("the optional signup waitlist cannot be activated without shared limits", () => {
  const denied = loadConfig({
    NODE_ENV: "development", IDENTITY_SIGNUP_WAITLIST: "true", IDENTITY_RATE_MODE: "local",
  });
  assert.equal(denied.status,1);
  assert.match(denied.stderr,/Signup waitlist requires shared rate limiting/);
  assert.equal(loadConfig({ IDENTITY_SIGNUP_WAITLIST:"true" }).status,0);
});

test("Auth bases reject ambiguous URL components while preserving HTTPS gateway paths", () => {
  for (const value of [
    "https://auth.example.test?next=elsewhere",
    "https://auth.example.test/#",
    "https://name@auth.example.test",
    "https:///auth.example.test",
    "https://auth.example.test /gateway",
  ]) {
    const result = loadConfig({ SUPABASE_URL: value });
    assert.equal(result.status, 1, value);
    assert.match(result.stderr, /SUPABASE_URL/);
  }
  const gateway = loadConfig({ SUPABASE_URL: "https://auth.example.test/gateway/" });
  assert.equal(gateway.status, 0, gateway.stderr);
  assert.equal(JSON.parse(gateway.stdout).provider, "https://auth.example.test/gateway");
});

test("CORS allowlist validates and normalizes browser origins at startup", () => {
  for (const value of ["null", "https://product.example.test/path", "https://*.example.test", "https://product.example.test?"]) {
    const result = loadConfig({ NODE_ENV: "development", ALLOWED_ORIGINS: value });
    assert.equal(result.status, 1, value);
    assert.match(result.stderr, /ALLOWED_ORIGINS/);
  }
  const configured = loadConfig({
    NODE_ENV: "development",
    APP_URL: "http://localhost:5173/",
    ALLOWED_ORIGINS: " https://Product.example.test:443/, http://localhost:4000 ",
  });
  assert.equal(configured.status, 0, configured.stderr);
  assert.deepEqual(JSON.parse(configured.stdout).origins, [
    "https://product.example.test", "http://localhost:4000",
  ]);
});

test("owner customer suspension is disabled unless explicitly configured", () => {
  assert.equal(JSON.parse(loadConfig({}).stdout).ownerSuspension,false);
  assert.equal(JSON.parse(loadConfig({IDENTITY_OWNER_CUSTOMER_SUSPENSION:"true"}).stdout).ownerSuspension,true);
  assert.equal(loadConfig({IDENTITY_OWNER_CUSTOMER_SUSPENSION:"1"}).status,1);
});


test("repeated password denial signals are opt-in and require shared rates", () => {
  const normal=loadConfig({});
  assert.equal(normal.status,0);
  assert.equal(JSON.parse(normal.stdout).denialSignal,false);
  const enabled=loadConfig({IDENTITY_LOGIN_DENIAL_SIGNAL:"true"});
  assert.equal(enabled.status,0,enabled.stderr);
  assert.equal(JSON.parse(enabled.stdout).denialSignal,true);
  const local=loadConfig({IDENTITY_LOGIN_DENIAL_SIGNAL:"true",NODE_ENV:"development",IDENTITY_RATE_MODE:"local"});
  assert.equal(local.status,1);
  assert.match(local.stderr,/Password denial signal requires shared rate limiting/);
});


test("privileged networks require explicit valid configuration and are otherwise off", () => {
  assert.equal(JSON.parse(loadConfig({}).stdout).privilegedNetworks,false);
  const approved=loadConfig({IDENTITY_PRIVILEGED_NETWORKS:"192.0.2.0/24,2001:db8:1::/48"});
  assert.equal(approved.status,0,approved.stderr);
  assert.equal(JSON.parse(approved.stdout).privilegedNetworks,true);
  const invalid=loadConfig({IDENTITY_PRIVILEGED_NETWORKS:"0.0.0.0/0"});
  assert.equal(invalid.status,1);
  assert.match(invalid.stderr,/Use explicit IPv4 or IPv6 CIDRs for privileged networks/);
});

test("recognized public and privileged key formats cannot be cross-wired even when distinct", () => {
  const legacy=role=>"fixture."+Buffer.from(JSON.stringify({role})).toString("base64url")+".signature";
  for (const key of ["sb_secret_synthetic_wrong_slot",legacy("service_role"),legacy("supabase_admin")]) {
    const result=loadConfig({SUPABASE_PUBLISHABLE_KEY:key});
    assert.equal(result.status,1);
    assert.match(result.stderr,/The public Supabase client cannot use a privileged key/);
    assert.ok(!result.stderr.includes(key));
  }
  for (const key of ["sb_publishable_synthetic_wrong_slot",legacy("anon")]) {
    const result=loadConfig({SUPABASE_SERVICE_ROLE_KEY:key});
    assert.equal(result.status,1);
    assert.match(result.stderr,/Never use a public API key as the privileged service-role key/);
    assert.ok(!result.stderr.includes(key));
  }
  assert.equal(loadConfig({
    SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",SUPABASE_SERVICE_ROLE_KEY:"sb_secret_fixture",
  }).status,0);
  assert.equal(loadConfig({
    SUPABASE_PUBLISHABLE_KEY:legacy("anon"),SUPABASE_SERVICE_ROLE_KEY:legacy("service_role"),
  }).status,0);
});
