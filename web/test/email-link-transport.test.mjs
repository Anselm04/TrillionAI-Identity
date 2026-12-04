import assert from "node:assert/strict";
import test from "node:test";
import { emailLinkTransport } from "../src/email-link-transport.ts";

const otp = new URL("https://identity.example.invalid/auth/v1/otp");
const callback = "https://product.example.invalid/sign-in/link";
const configured = new URL(otp);
configured.searchParams.set("redirect_to", callback);
const challenge = "A".repeat(43);
test("only exact opt-in SDK mail requests send email and PKCE challenge to the neutral API", async () => {
  const sent = [];
  const transport = emailLinkTransport({
    providerUrl: otp.origin, apiUrl: "https://api.example.invalid", callbackUrl: callback,
    transport: async (input, init) => { sent.push([String(input), init]); return new Response("{}"); },
  });
  const body = { email: "fixture@example.invalid", create_user: false, code_challenge: challenge, code_challenge_method: "s256" };
  const request = { method: "POST", headers: { Authorization: "Bearer test-only" }, body: JSON.stringify(body) };
  await transport(new Request(configured, request));
  const [target, delivered] = sent[0];
  assert.equal(target, "https://api.example.invalid/auth/passwordless/link");
  assert.deepEqual(JSON.parse(delivered.body), { email: body.email, codeChallenge: challenge });
  assert.equal(delivered.headers.Authorization, undefined);
  assert.equal(delivered.credentials, "omit");
  const invalid = await transport(configured, { ...request, body: JSON.stringify({ ...body, create_user: true }) });
  assert.equal(invalid.status, 400);
  assert.equal(sent.length, 1);
  await transport(otp, request);
  assert.equal(sent[1][0], otp.href);
});
