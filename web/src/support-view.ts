const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const instant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/;
export function supportReference(input:string): string|null {
  const value=input.trim().toLowerCase();
  return uuid.test(value) ? value : null;
}

function fields(value:unknown, keys:readonly string[]): value is Record<string,unknown> {
  return typeof value==="object" && value!==null && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
}

export function supportGrant(data:unknown, now=Date.now()): {id:string; expiresAt:number}|null {
  if (!fields(data,["grant_id","expires_at"]) || typeof data.grant_id!=="string" ||
      typeof data.expires_at!=="string" || !instant.test(data.expires_at)) return null;
  const id=supportReference(data.grant_id);
  const expiresAt=Date.parse(data.expires_at);
  return id && Number.isFinite(expiresAt) && expiresAt>now &&
    expiresAt<=now+11*60*1000 ? {id,expiresAt} : null;
}

export function supportSnapshot(data:unknown): {authenticatorConfigured:boolean}|null {
  if (!fields(data,["email_verified","authenticator_configured"]) ||
      data.email_verified!==true || typeof data.authenticator_configured!=="boolean") return null;
  return {authenticatorConfigured:data.authenticator_configured};
}

/** Each status confirms only the corresponding server operation. */
export function supportReceiptStatus(action:"grant"|"revoke"|"read", status:number|undefined):boolean{
  return status===(action==="grant"?201:action==="revoke"?204:200);
}
