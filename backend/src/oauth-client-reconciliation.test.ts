import { createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reconcilePublicOAuthClient } from "./oauth-client-reconciliation.js";

const clientId = "5bbdc367-b957-4107-a270-a8f3a0396dca";
const redirectUris = ["https://app.example/callback", "https://app.example/account?mode=login"];
const projectUrl = "https://identity.example";
const serviceRoleKey = "fixture-service-role";
const providerResponse = {
  client_id: clientId,
  client_type: "public",
  token_endpoint_auth_method: "none",
  registration_type: "manual",
  redirect_uris: [...redirectUris].reverse(),
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
};
let payload: unknown;
let status: number;
let endpoint: URL;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.url !== `/auth/v1/admin/oauth/clients/${clientId}` ||
      req.headers.authorization !== `Bearer ${serviceRoleKey}` ||
      req.headers.apikey !== serviceRoleKey) {
    res.writeHead(400).end();
    return;
  }
  res.writeHead(status, { "Content-Type": "application/json", Location: "/unexpected" });
  res.end(JSON.stringify(payload));
});
beforeAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fixture port");
  endpoint = new URL(`http://127.0.0.1:${address.port}`);
});
afterAll(async () => {
  if (server.listening) {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

async function reconcile() {
  let observed: { url: URL; options?: RequestInit } | undefined;
  const result = await reconcilePublicOAuthClient({
    supabaseUrl: projectUrl, serviceRoleKey, clientId, redirectUris,
    request: (url, options) => {
      const requested = new URL(String(url));
      observed = { url: requested, options };
      return fetch(new URL(requested.pathname, endpoint), options);
    },
  });
  expect(observed?.url.origin).toBe(projectUrl);
  expect(observed?.options?.redirect).toBe("error");
  expect(observed?.options?.signal).toBeInstanceOf(AbortSignal);
  return result;
}

describe("public OAuth registration reconciliation", () => {
  it.each([
    ["exact callback set in any order", {}, "match"],
    ["different client ID", { client_id: "cb4e8486-7aed-467d-981b-1d84b657bd26" }, "mismatch"],
    ["confidential client", { client_type: "confidential" }, "mismatch"],
    ["client secret in a public response", { client_secret: "fixture" }, "mismatch"],
    ["client authentication required", { token_endpoint_auth_method: "client_secret_post" }, "mismatch"],
    ["dynamic registration", { registration_type: "dynamic" }, "mismatch"],
    ["missing callback", { redirect_uris: [redirectUris[0]] }, "mismatch"],
    ["duplicate callback", { redirect_uris: [redirectUris[0], redirectUris[0]] }, "mismatch"],
    ["changed callback", { redirect_uris: [redirectUris[0], "https://app.example/other"] }, "mismatch"],
    ["missing authorization code grant", { grant_types: ["refresh_token"] }, "mismatch"],
    ["missing code response type", { response_types: [] }, "mismatch"],
  ])("checks %s", async (_label, changes, expected) => {
    status = 200;
    payload = { ...providerResponse, ...changes };
    expect(await reconcile()).toBe(expected);
  });

  it.each([[404, "missing"], [401, "unavailable"], [302, "unavailable"], [503, "unavailable"]])(
    "handles provider status %s", async (providerStatus, expected) => {
      status = providerStatus;
      payload = {};
      expect(await reconcile()).toBe(expected);
    },
  );

  it("rejects untrusted project URL shapes before sending privileged credentials", async () => {
    for (const supabaseUrl of ["http://identity.example", "https://identity.example/path",
      "https://user:password@identity.example", "https://identity.example/?extra=1"]) {
      expect(await reconcilePublicOAuthClient({
        supabaseUrl, serviceRoleKey, clientId, redirectUris,
        request: () => Promise.resolve(Response.json(providerResponse)),
      })).toBe("unavailable");
    }
  });
});
