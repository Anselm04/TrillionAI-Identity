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

const hint=/^tai_sk_[0-9a-f]{8}$/;
type ServiceCredentialRow={id:string;name:string;secret_hint:string;scopes:string[];expires_at:string;revoked_at:string|null};
function object(value:unknown,count:number):value is Record<string,unknown>{
  return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===count;
}
function id(value:unknown):value is string{
  return typeof value==="string"&&value.length===36&&uuid.test(value);
}
function date(value:unknown):value is string{
  return typeof value==="string"&&/^\d{4}-\d\d-\d\dT/.test(value)&&Number.isFinite(Date.parse(value));
}
export function readServiceCredentialPage(status:number|undefined,value:unknown,after:string|null){
  if(status!==200||!object(value,2)||!Array.isArray(value.credentials)||value.credentials.length>100||
     (value.next_cursor!==null&&!id(value.next_cursor)))return null;
  const credentials:ServiceCredentialRow[]=[];
  let previous=after?.toLowerCase()??"";
  for(const row of value.credentials){
    if(!object(row,8)||!id(row.id)||typeof row.name!=="string"||!row.name.trim()||row.name.length>100||
       typeof row.secret_hint!=="string"||row.secret_hint.length!==15||!hint.test(row.secret_hint)||
       !Array.isArray(row.scopes)||row.scopes.length!==1||row.scopes[0]!=="identity:service:read"||
       !date(row.created_at)||!date(row.expires_at)||(row.revoked_at!==null&&!date(row.revoked_at))||
       (row.last_used_at!==null&&!date(row.last_used_at)))return null;
    const key=row.id.toLowerCase();
    if(key<=previous)return null;
    previous=key;
    credentials.push({id:key,name:row.name,secret_hint:row.secret_hint,scopes:[row.scopes[0]],
      expires_at:row.expires_at,revoked_at:row.revoked_at});
  }
  if(value.next_cursor!==null&&(credentials.length!==100||value.next_cursor.toLowerCase()!==previous))return null;
  return {credentials,next_cursor:value.next_cursor};
}
export function serviceCredentialRevocationConfirmed(status:number|undefined):boolean{
  return status===204;
}
