import { expect, it } from "vitest";
import { managedOAuthProvider } from "./managed-oauth-provider.js";

const callbacks = ["https://product.example/callback"];
const client = "31000000-0000-4000-8000-000000000001";
const name = "Test [Identity 21000000-0000-4000-8000-000000000001]";
const payload = {
  client_id: client,
  client_name: name,
  client_type: "public",
  registration_type: "manual",
  token_endpoint_auth_method: "none",
  redirect_uris: callbacks,
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
};

it("uses the configured provider and public authorization-code registration", async () => {
  const provider = managedOAuthProvider("https://project.example", "fixture-key", async (url, request) => {
    expect(String(url)).toBe("https://project.example/auth/v1/admin/oauth/clients");
    expect(request?.method).toBe("POST");
    expect(request?.redirect).toBe("error");
    expect(JSON.parse(String(request?.body))).toEqual({
      client_name: name, client_type: "public", token_endpoint_auth_method: "none",
      redirect_uris: callbacks, grant_types: ["authorization_code", "refresh_token"],
    });
    return Response.json(payload, { status: 201 });
  });
  expect(await provider.provision(name, callbacks)).toBe(client);
});

it("requires the identity marker when recovering a provider client", async () => {
  const provider = managedOAuthProvider("https://project.example", "fixture-key",
    async () => Response.json({ ...payload, client_name: "Different registration" }));
  await expect(provider.verify(client, name, callbacks)).rejects.toThrow("differs");
});

it("cannot confirm a missing client unless the admin collection is available", async () => {
  let reachable = false;
  const provider = managedOAuthProvider("https://project.example", "fixture-key", async (url, request) => {
    if (request?.method === "DELETE") {
      expect(String(url)).toMatch(new RegExp(client + "$"));
      return new Response(null, { status: 404 });
    }
    return new Response(null, { status: reachable ? 200 : 404 });
  });
  await expect(provider.revoke(client)).rejects.toThrow("could not be confirmed");
  reachable = true;
  await expect(provider.revoke(client)).resolves.toBeUndefined();
});

it("recovers exactly one interrupted create using the provider marker without issuing a second create", async () => {
  let duplicates = false;
  const provider = managedOAuthProvider("https://project.example", "fixture-key", async (url, request) => {
    expect(request?.method).toBe("GET");
    if (String(url).endsWith("/" + client)) return Response.json(payload);
    const entry = { client_id: client, client_name: name };
    return Response.json({ clients: duplicates ? [entry, entry] : [entry] });
  });
  await expect(provider.findPending(name, callbacks)).resolves.toBe(client);
  duplicates = true;
  await expect(provider.findPending(name, callbacks)).rejects.toThrow("Multiple matching");
});
