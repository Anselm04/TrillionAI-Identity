export type AccountSession = {
  id: string;
  created_at: string | null;
  updated_at: string | null;
  current_session: boolean;
  last_refreshed_at?: string | null;
  session_kind?: "account" | "connected_application";
};
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const basic = new Set(["id","created_at","updated_at","current_session"]);
const detail = new Set([...basic,"last_refreshed_at","session_kind"]);
const object = (value:unknown): value is Record<string,unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const date = (value:unknown): value is string|null =>
  value === null || (typeof value === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/i.test(value) &&
    Number.isFinite(Date.parse(value)));

export function readSessionInventory(value:unknown, activeId:string, status:number|undefined): AccountSession[] | null {
  if (status !== 200 || !object(value) || Object.keys(value).length !== 1 ||
      !Object.hasOwn(value,"sessions") || !Array.isArray(value.sessions)) return null;
  const seen=new Set<string>();
  const output:AccountSession[]=[];
  for (const row of value.sessions) {
    if (!object(row)) return null;
    const {id,created_at,updated_at,current_session,last_refreshed_at,session_kind}=row;
    const extended=Object.hasOwn(row,"last_refreshed_at")||Object.hasOwn(row,"session_kind");
    const allowed=extended?detail:basic;
    if (Object.keys(row).length!==allowed.size || !Object.keys(row).every(k=>allowed.has(k)) ||
        typeof id!=="string" || id.length!==36 || !uuid.test(id) ||
        typeof current_session!=="boolean" || !date(created_at) || !date(updated_at) ||
        (extended && (!date(last_refreshed_at) ||
          (session_kind!=="account" && session_kind!=="connected_application")))) return null;
    const key=id.toLowerCase();
    if (seen.has(key) || current_session!==(key===activeId.toLowerCase())) return null;
    seen.add(key);
    output.push({id:key,created_at,updated_at,current_session,
      ...(extended && {last_refreshed_at:last_refreshed_at as string|null,session_kind:session_kind as AccountSession["session_kind"]})});
  }
  return seen.has(activeId.toLowerCase()) ? output : null;
}
