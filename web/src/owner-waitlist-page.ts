const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const instant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/;
const date = (value: unknown): value is string =>
  typeof value === "string" && instant.test(value) && Number.isFinite(Date.parse(value));
const identifier = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
const fields = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

export type WaitlistCursor = { after_id: string; after_time: string };
export type WaitlistRequest = { request_id: string; email: string; requested_at: string; expires_at: string };
export const ownerWaitlistPageSize = 20;

export function validatedWaitlistPage(data: unknown): { requests: WaitlistRequest[]; next: WaitlistCursor | null } | null {
  if (!fields(data, ["requests", "next"]) || !Array.isArray(data.requests) ||
      data.requests.length > ownerWaitlistPageSize) return null;
  const requests: WaitlistRequest[] = [];
  const ids = new Set<string>();
  for (const row of data.requests) {
    if (!fields(row, ["request_id", "email", "requested_at", "expires_at"]) ||
        !identifier(row.request_id) || ids.has(row.request_id.toLowerCase()) ||
        typeof row.email !== "string" || row.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email) ||
        !date(row.requested_at) || !date(row.expires_at) || Date.parse(row.expires_at) <= Date.parse(row.requested_at)) return null;
    ids.add(row.request_id.toLowerCase());
    requests.push({ request_id: row.request_id, email: row.email, requested_at: row.requested_at, expires_at: row.expires_at });
  }
  const last = requests.at(-1);
  if (data.next === null) return requests.length < ownerWaitlistPageSize ? { requests, next: null } : null;
  if (requests.length !== ownerWaitlistPageSize || !last || !fields(data.next, ["after_id", "after_time"]) ||
      data.next.after_id !== last.request_id || data.next.after_time !== last.requested_at) return null;
  return { requests, next: { after_id: last.request_id, after_time: last.requested_at } };
}

export function ownerWaitlistPagePath(cursor: WaitlistCursor | null): string {
  const query = new URLSearchParams({ limit: String(ownerWaitlistPageSize) });
  if (cursor) {
    query.set("after_id", cursor.after_id);
    query.set("after_time", cursor.after_time);
  }
  return "/owner/signup-waitlist?" + query;
}
