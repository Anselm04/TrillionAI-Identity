const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const instant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/;
const fields = (value:unknown, keys:readonly string[]): value is Record<string,unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));

export const domainJoinPageSize = 20;
export type DomainJoinRequest = { request_id: string; email: string; requested_at: string };
export function validatedDomainJoinPage(data:unknown,after:string|null=null): { requests:DomainJoinRequest[]; next:string|null } | null {
  if (!fields(data,["requests","next"]) || !Array.isArray(data.requests) ||
      data.requests.length > domainJoinPageSize) return null;
  const requests:DomainJoinRequest[] = [];
  if (after!==null&&!uuid.test(after))return null;
  let previous=after?.toLowerCase()??"";
  for (const row of data.requests) {
    if (!fields(row,["request_id","email","requested_at"]) ||
        typeof row.request_id !== "string" || !uuid.test(row.request_id) ||
        row.request_id.toLowerCase()<=previous ||
        typeof row.email !== "string" || row.email.length > 254 || !email.test(row.email) ||
        typeof row.requested_at !== "string" || !instant.test(row.requested_at) ||
        !Number.isFinite(Date.parse(row.requested_at))) return null;
    previous=row.request_id.toLowerCase();
    requests.push({request_id:row.request_id,email:row.email,requested_at:row.requested_at});
  }
  const last = requests.at(-1);
  if (data.next === null) return requests.length < domainJoinPageSize ? { requests, next:null } : null;
  if (requests.length !== domainJoinPageSize || !last || data.next !== last.request_id) return null;
  return {requests,next:last.request_id};
}

export function domainJoinPagePath(org:string, after:string|null):string {
  if (!uuid.test(org) || (after !== null && !uuid.test(after))) throw Error("Invalid join review scope.");
  const query = new URLSearchParams({limit:String(domainJoinPageSize)});
  if (after) query.set("after",after);
  return "/v1/organisations/" + org + "/domain-join-requests?" + query;
}
