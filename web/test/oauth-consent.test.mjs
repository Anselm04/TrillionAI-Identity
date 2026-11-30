import test from "node:test";
import assert from "node:assert/strict";
import { authorizationId, createConsentClient, consentRedirect } from "../src/oauth-consent.ts";
import { beginAuthorization, exchangeTrustedCallback } from "../../sdk/typescript/oauth.ts";

const id = "12345678901234567890123456789012";
const project = "https://identity.example";
const registration = { issuer: project + "/auth/v1", clientId: "app", redirectUri: "https://app.example/callback?mode=login" };

test("consent approval returns to the product and completes its PKCE exchange", async () => {
  const { transaction, authorizationUrl } = await beginAuthorization(registration);
  const authorization = new URL(authorizationUrl);
  const callback = new URL(registration.redirectUri);
  callback.searchParams.set("code", "provider-code");
  callback.searchParams.set("state", authorization.searchParams.get("state"));
  const signal = new AbortController().signal;

  const client = createConsentClient(project, "public-key", async (url, init) => {
    assert.equal(url.origin, project);
    assert.equal(init.redirect, "error");
    assert.equal(init.signal, signal);
    assert.equal(init.headers.apikey, "public-key");
    assert.equal(init.headers.Authorization, "Bearer customer-token");
    if (init.method === "GET") {
      assert.equal(url.pathname, "/auth/v1/oauth/authorizations/" + id);
      return Response.json({ authorization_id: id, client: { id: "app" }, redirect_uri: registration.redirectUri });
    }
    assert.equal(url.pathname, "/auth/v1/oauth/authorizations/" + id + "/consent");
    assert.deepEqual(JSON.parse(init.body), { action: "approve" });
    return Response.json({ redirect_url: callback.href });
  });
  const result = await client.load(id, "customer-token", signal);
  assert.equal(result.kind, "decision");
  assert.equal(result.details.clientName, "app");
  const callbackUrl = await client.decide(id, "customer-token", "approve", result.details.callback, signal);
  const tokens = await exchangeTrustedCallback({
    registration, callbackUrl, transaction,
    fetcher: async (url, init) => {
      assert.equal(new URL(url).pathname, "/auth/v1/oauth/token");
      assert.equal(init.body.get("code"), "provider-code");
      assert.equal(init.body.get("code_verifier"), transaction.verifier);
      return Response.json({ access_token: "access", refresh_token: "refresh", token_type: "bearer", expires_in: 3600 });
    },
  });
  assert.equal(tokens.access_token, "access");
});

test("denial preserves registered callback parameters and refuses a code", () => {
  const expected = new URL(registration.redirectUri);
  const denied = registration.redirectUri + "&error=access_denied&state=test";
  assert.equal(consentRedirect(denied, "deny", expected), denied);
  assert.throws(() => consentRedirect(denied + "&code=bad", "deny", expected));
});

test("rejects changed, insecure and ambiguous redirects", () => {
  const expected = new URL(registration.redirectUri);
  for (const destination of [
    "https://different.example/callback?mode=login&code=code&state=test",
    "http://app.example/callback?mode=login&code=code&state=test",
    "https://app.example/callback?mode=other&code=code&state=test",
    registration.redirectUri + "&code=code&state=first&state=second",
  ]) assert.throws(() => consentRedirect(destination, "approve", expected));
});

test("validates authorization ID and stops before requesting an aborted authorization", async () => {
  assert.equal(authorizationId("?authorization_id=" + id), id);
  assert.equal(authorizationId("?authorization_id=" + id + "&authorization_id=" + id), null);
  assert.equal(authorizationId("?authorization_id=../other"), null);
  let sent = false;
  const client = createConsentClient(project, "key", async () => { sent = true; });
  await assert.rejects(client.load(id, "token", AbortSignal.abort()));
  assert.equal(sent, false);
});

test("supports existing provider consent and rejects mismatched authorization details", async () => {
  const url = registration.redirectUri + "&code=code&state=test";
  const signal = new AbortController().signal;
  const approved = createConsentClient(project, "key", async () => Response.json({ redirect_url: url }));
  assert.deepEqual(await approved.load(id, "token", signal), { kind: "redirect", url });
  const wrong = createConsentClient(project, "key", async () => Response.json({ authorization_id: "different" }));
  await assert.rejects(wrong.load(id, "token", signal), /Invalid consent details/);
});
