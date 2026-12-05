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

// PostgreSQL orders the existing cursor by timestamp then UUID. Date.parse
// alone discards fractional precision beyond milliseconds.
function nanosAfterMillis(value:string):number{
  return Number((value.match(/\.(\d+)/)?.[1]??"").padEnd(9,"0").slice(3,9));
}
function compareRequest(a:WaitlistCursor,b:WaitlistCursor):number{
  const difference=Date.parse(a.after_time)-Date.parse(b.after_time);
  if(difference)return difference;
  const finer=nanosAfterMillis(a.after_time)-nanosAfterMillis(b.after_time);
  if(finer)return finer;
  const aId=a.after_id.toLowerCase(),bId=b.after_id.toLowerCase();
  return aId===bId?0:aId<bId?-1:1;
}
export function validatedWaitlistPage(data: unknown,after:WaitlistCursor|null=null): { requests: WaitlistRequest[]; next: WaitlistCursor | null } | null {
  if (!fields(data, ["requests", "next"]) || !Array.isArray(data.requests) ||
      data.requests.length > ownerWaitlistPageSize) return null;
  if(after&&(!identifier(after.after_id)||!date(after.after_time)))return null;
  let previous=after;
  const requests: WaitlistRequest[] = [];
  const ids = new Set<string>();
  for (const row of data.requests) {
    if (!fields(row, ["request_id", "email", "requested_at", "expires_at"]) ||
        !identifier(row.request_id) || ids.has(row.request_id.toLowerCase()) ||
        typeof row.email !== "string" || row.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email) ||
        !date(row.requested_at) || !date(row.expires_at) || Date.parse(row.expires_at) <= Date.parse(row.requested_at)) return null;
    const position={after_id:row.request_id,after_time:row.requested_at};
    if(previous&&compareRequest(position,previous)<=0)return null;
    previous=position;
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
