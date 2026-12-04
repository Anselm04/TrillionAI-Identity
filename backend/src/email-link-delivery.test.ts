import assert from "node:assert/strict";
import { test } from "vitest";
import { deliverEmailSignInLink } from "./email-link-delivery.js";

const config = { providerUrl: "https://identity.example.invalid/project", publishableKey: "fixture-public-key", appUrl: "https://product.example.invalid" };
const input = { email: "synthetic@example.invalid", codeChallenge: "A".repeat(43) };
test("magic link binds the provider challenge to the configured callback and keeps delivery results private", async () => {
  for (const status of [200, 422, 429, 503]) {
    const outgoing: Array<{ target: URL; init: RequestInit | undefined }> = [];
    const result = await deliverEmailSignInLink(config, input, async (url, init) => {
      outgoing.push({ target: new URL(String(url)), init });
      return new Response("provider fixture detail", { status });
    });
    assert.equal(outgoing.length, 1);
    const { target, init } = outgoing[0]!;
    assert.equal(target.origin, "https://identity.example.invalid");
    assert.equal(target.pathname, "/project/auth/v1/otp");
    assert.equal(target.searchParams.get("redirect_to"), "https://product.example.invalid/sign-in/link");
    assert.equal(init?.redirect, "error");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      email: input.email, create_user: false, code_challenge: input.codeChallenge, code_challenge_method: "s256",
    });
    assert.equal(result, undefined);
  }
});
