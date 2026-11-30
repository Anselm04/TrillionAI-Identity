import { z } from "zod";
import { providerRegistration } from "./oauth-client-reconciliation.js";

const id = z.string().uuid();
const managedRegistration = providerRegistration.extend({
  client_name: z.string(),
});

export function managedOAuthProvider(projectUrl: string, serviceRoleKey: string, request = fetch) {
  const project = new URL(projectUrl);
  if (project.protocol !== "https:" || project.username || project.password ||
      project.pathname !== "/" || project.search || project.hash) {
    throw Error("Invalid Supabase project URL.");
  }
  const issuer = new URL("/auth/v1", project).href;
  const endpoint = new URL(issuer + "/admin/oauth/clients");

  async function send(method: "GET" | "POST" | "DELETE", clientId?: string, body?: object) {
    const url = clientId ? new URL(endpoint.href + "/" + id.parse(clientId)) : endpoint;
    return request(url, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async function registration(response: Response, name: string, callbacks: string[]) {
    if (!response.ok) {
      await response.body?.cancel();
      throw Error("Supabase OAuth registration could not be confirmed.");
    }
    const value = managedRegistration.parse(await response.json());
    if (value.client_name !== name || value.redirect_uris.length !== callbacks.length ||
        !callbacks.every(callback => value.redirect_uris.includes(callback))) {
      throw Error("Supabase OAuth registration differs from the registry.");
    }
    return value.client_id;
  }

  return {
    issuer,
    async provision(name: string, callbacks: string[]) {
      return registration(await send("POST", undefined, {
        client_name: name,
        client_type: "public",
        token_endpoint_auth_method: "none",
        redirect_uris: callbacks,
        grant_types: ["authorization_code", "refresh_token"],
      }), name, callbacks);
    },
    async findPending(name: string, callbacks: string[]) {
      const response = await send("GET");
      if (!response.ok) {
        await response.body?.cancel();
        throw Error("Unable to look up the pending provider registration.");
      }
      const listing = z.object({
        clients: z.array(z.object({ client_id: id, client_name: z.string().optional() }))
          .max(5000).default([]),
      }).parse(await response.json());
      const matches = listing.clients.filter(client => client.client_name === name);
      if (matches.length !== 1) {
        throw Error(matches.length ? "Multiple matching OAuth clients require operator reconciliation."
          : "Pending provider registration not found. Another create was not attempted.");
      }
      const expected = matches[0]!.client_id;
      const actual = await registration(await send("GET", expected), name, callbacks);
      if (actual.toLowerCase() !== expected.toLowerCase()) throw Error("Supabase returned a different client ID.");
      return actual;
    },
    async verify(clientId: string, name: string, callbacks: string[]) {
      const actual = await registration(await send("GET", clientId), name, callbacks);
      if (actual.toLowerCase() !== clientId.toLowerCase()) throw Error("Supabase returned a different client ID.");
    },
    async revoke(clientId: string) {
      const response = await send("DELETE", clientId);
      await response.body?.cancel();
      if (response.status === 204) return;
      if (response.status === 404) {
        // A disabled OAuth server can also respond with 404. Confirm the admin
        // collection is reachable before treating the client as already deleted.
        const list = await send("GET");
        await list.body?.cancel();
        if (list.ok) return;
      }
      throw Error("Supabase OAuth revocation could not be confirmed.");
    },
  };
}
