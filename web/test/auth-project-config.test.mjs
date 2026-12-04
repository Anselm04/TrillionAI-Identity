import assert from "node:assert/strict";
import test from "node:test";
import { browserAuthProjectConfig } from "../src/auth-project-config.ts";

test("retains canonical hosted Supabase project storage and normalizes its URL", () => {
  assert.deepEqual(browserAuthProjectConfig("https://PROJECT.supabase.co/", false), {
    providerUrl: "https://project.supabase.co",
    storageKey: "sb-project-auth-token",
  });
});

test("custom provider storage keys are stable and scoped to the complete provider URL", () => {
  const configured = browserAuthProjectConfig("https://auth.product.example/service", false);
  assert.deepEqual(configured, browserAuthProjectConfig("https://AUTH.product.example:443/service/", false));
  const keys = [
    configured.storageKey,
    ...["https://auth.other.example/service", "https://auth.product.example:8443/service",
        "https://auth.product.example/another"].map(url => browserAuthProjectConfig(url, false).storageKey),
  ];
  assert.equal(new Set(keys).size, keys.length);
});

test("rejects ambiguous or non-HTTPS provider input outside local development", () => {
  for (const input of ["auth.example.invalid", "https:auth.example.invalid",
    "https://example.invalid?extra", "https://example.invalid/#hash",
    "https://name:secret@example.invalid", "https:///example.invalid", "http://example.invalid",
    "http://localhost:54321"]) {
    assert.throws(() => browserAuthProjectConfig(input, false), {
      message: "Identity public auth requires a valid provider URL",
    });
  }
  assert.equal(browserAuthProjectConfig("http://localhost:54321/", true).providerUrl, "http://localhost:54321");
  assert.equal(browserAuthProjectConfig("http://[::1]:54321/", true).providerUrl, "http://[::1]:54321");
  assert.throws(() => browserAuthProjectConfig("http://example.invalid", true));
});
