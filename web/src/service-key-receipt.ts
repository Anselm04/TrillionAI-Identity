const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const serviceKey = /^tai_sk_[0-9a-f]{64}$/;

export function parseOneTimeServiceKey(body: unknown, expectedName: string): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const row = body as Record<string, unknown>;
  if (row.one_time_display !== true || row.name !== expectedName ||
      typeof row.id !== "string" || row.id.length !== 36 || !uuid.test(row.id) ||
      typeof row.secret !== "string" || row.secret.length !== 71 || !serviceKey.test(row.secret) ||
      typeof row.expires_at !== "string" ||
      !Array.isArray(row.scopes) || row.scopes.length !== 1 ||
      row.scopes[0] !== "identity:service:read") return null;
  const expiry = Date.parse(row.expires_at);
  return Number.isFinite(expiry) && new Date(expiry).toISOString() === row.expires_at
    ? row.secret : null;
}
