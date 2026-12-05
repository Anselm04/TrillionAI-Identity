import assert from "node:assert/strict";
import test from "node:test";
import { resolveBrowserIdentityApiOrigin as origin, resolveBrowserIdentityApiTarget as target } from "../src/identity-api-origin.ts";
import { emailLinkTransport } from "../src/email-link-transport.ts";

test("release requires an explicitly configured HTTPS API origin", () => {
  assert.equal(origin("https://identity.example.invalid/", false), "https://identity.example.invalid");
  assert.throws(() => origin(undefined, false));
  assert.throws(() => origin("http://localhost:3000", false));
  assert.throws(() => origin("http://127.0.0.1:3000", false));
  assert.throws(() => origin("https://identity.example.invalid/private", false));
  assert.throws(() => origin("https://identity.example.invalid/?debug=true", false));
});

test("local browser development remains usable without weakening release configuration", () => {
  assert.equal(origin(undefined, true), "http://localhost:3000");
  assert.equal(origin("http://[::1]:3000", true), "http://[::1]:3000");
  assert.throws(() => origin("http://identity.example.invalid", true));
  const configured = origin("https://identity.example.invalid", false);
  assert.equal(target(configured, "/v1/accounts?after=a%2Fb").href,
    "https://identity.example.invalid/v1/accounts?after=a%2Fb");
  assert.throws(() => target(configured, "/v1/accounts#fragment"));
});

test("email link transport follows the same release origin policy", () => {
  const opts = {
    providerUrl: "https://auth.example.invalid",
    callbackUrl: "https://product.example.invalid/sign-in/link",
    transport: async () => assert.fail("configuration must not send a request"),
  };
  assert.throws(() => emailLinkTransport({ ...opts, apiUrl: "http://127.0.0.1:3000" }));
  assert.equal(typeof emailLinkTransport({ ...opts, development: true }), "function");
  assert.equal(typeof emailLinkTransport({ ...opts, apiUrl: "https://identity.example.invalid" }), "function");
});
