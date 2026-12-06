import { z } from "zod";
import { authenticatedIdentityTokenAudience, authenticatedPermanentIdentity, authenticatedSessionId } from "./session-id.js";

// Supabase Auth accepts compact refresh credentials for existing sessions.
// The provider, not this shape check, authenticates and rotates credentials.
export const refreshCredentialSchema = z.union([
  z.string().regex(/^[a-z0-9]{12}$/),
  z.string().min(20),
]);

/**
 * Use only AFTER Supabase getUser(access_token) verifies the exact refreshed
 * bearer. A newly issued token is not proof that its auth.sessions row remains
 * active at Identity's authorization boundary.
 */
export function refreshedSessionBinding(input: {
  accessToken: string;
  refreshUserId: string | undefined;
  verifiedUserId: string | undefined;
  verifiedContactConfirmed: boolean;
  verifiedUserAnonymous?: unknown;
}): { userId: string; sessionId: string } | null {
  if (!input.refreshUserId || !input.verifiedUserId ||
      input.refreshUserId !== input.verifiedUserId || !input.verifiedContactConfirmed ||
      !authenticatedIdentityTokenAudience(input.accessToken, input.verifiedUserId) ||
      !authenticatedPermanentIdentity(input.accessToken, input.verifiedUserId, input.verifiedUserAnonymous)) return null;
  const sessionId=authenticatedSessionId(input.accessToken,input.verifiedUserId);
  return sessionId ? {userId:input.verifiedUserId,sessionId} : null;
}

/** Any missing or errored inventory result fails closed, never as active. */
export function refreshedSessionDecision(active: unknown, hasError: boolean):
  "active" | "revoked" | "unavailable" {
  if (hasError || typeof active !== "boolean") return "unavailable";
  return active ? "active" : "revoked";
}
