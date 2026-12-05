const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type LookupMethod = "email" | "customer_id";
export type CustomerSelector = { email: string } | { customer_id: string };

/** Rendering gate only. Identity still authorizes every request on the server. */
export function showOwnerCustomerLookup(
  flag: unknown, role: unknown, assurance: unknown, profileId: string | undefined,
  userId: string, sessionId: string | null,
): boolean {
  return flag === "true" && role === "owner" && assurance === "aal2" &&
    profileId === userId && uuid.test(userId) && typeof sessionId === "string" && uuid.test(sessionId);
}

export function customerLookupSelector(method: LookupMethod, input: string): CustomerSelector | null {
  const normalized = input.trim().toLowerCase();
  if (method === "customer_id") return uuid.test(normalized) ? { customer_id: normalized } : null;
  if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return null;
  return { email: normalized };
}

export function verifiedCustomerLookup(data: unknown, selector: CustomerSelector, ownerId: string): string | null {
  if (typeof data !== "object" || data === null || Object.keys(data).length !== 1 ||
      !Object.hasOwn(data, "customer_id") || !("customer_id" in data) ||
      typeof data.customer_id !== "string" || !uuid.test(data.customer_id)) return null;
  const id = data.customer_id.toLowerCase();
  if (id === ownerId.toLowerCase() || ("customer_id" in selector && id !== selector.customer_id)) return null;
  return id;
}

export function customerLookupMessage(status: number): string {
  if (status === 401 || status === 403) return "Verify private owner access before searching.";
  if (status === 404) return "No customer matched that exact detail.";
  if (status === 429) return "Too many lookups. Try again later.";
  return "Could not verify a customer lookup. Try again.";
}
