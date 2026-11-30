import { z } from "zod";
import { redirectUri } from "./developer-client.js";

const callbackList = z.array(redirectUri).min(1).max(10)
  .refine(values => new Set(values).size === values.length);
export const providerRegistration = z.object({
  client_id: z.string().uuid(),
  client_type: z.literal("public"),
  token_endpoint_auth_method: z.literal("none"),
  registration_type: z.literal("manual"),
  redirect_uris: callbackList,
  grant_types: z.array(z.string()).refine(grants => grants.includes("authorization_code")),
  response_types: z.tuple([z.literal("code")]),
  client_secret: z.never().optional(),
});

export async function reconcilePublicOAuthClient({
  supabaseUrl, serviceRoleKey, clientId, redirectUris, request = fetch,
}: {
  supabaseUrl: string;
  serviceRoleKey: string;
  clientId: string;
  redirectUris: string[];
  request?: typeof fetch;
}): Promise<"match" | "mismatch" | "missing" | "unavailable"> {
  if (!z.string().uuid().safeParse(clientId).success ||
      !callbackList.safeParse(redirectUris).success) return "mismatch";

  try {
    const project = new URL(supabaseUrl);
    if (project.protocol !== "https:" || project.username || project.password ||
        project.pathname !== "/" || project.search || project.hash) return "unavailable";

    const response = await request(new URL(`/auth/v1/admin/oauth/clients/${clientId}`, project), {
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      // The OAuth route can also return 404 when the OAuth server is disabled.
      return response.status === 404 ? "missing" : "unavailable";
    }

    const registration = providerRegistration.safeParse(await response.json());
    if (!registration.success) return "mismatch";
    const returned = registration.data;
    return returned.client_id.toLowerCase() === clientId.toLowerCase() &&
      returned.redirect_uris.length === redirectUris.length &&
      redirectUris.every(uri => returned.redirect_uris.includes(uri)) ? "match" : "mismatch";
  } catch {
    return "unavailable";
  }
}
