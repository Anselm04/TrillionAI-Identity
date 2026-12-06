const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const invitationCode = /^[A-Za-z0-9_-]{43}$/;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

export function issuedInvitation(value: unknown): {id:string;token:string;expiresAt:string} | null {
  const row = record(value);
  if (!row) return null;
  const { id, token, expiresAt } = row;
  if (typeof id !== "string" || !uuid.test(id) ||
      typeof token !== "string" || !invitationCode.test(token) ||
      typeof expiresAt !== "string") return null;
  const time = Date.parse(expiresAt);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== expiresAt) return null;
  return { id, token, expiresAt };
}

export function acceptedInvitation(value: unknown): boolean {
  const org = record(value)?.organisation_id;
  return typeof org === "string" && uuid.test(org);
}
