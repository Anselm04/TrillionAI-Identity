export type ClientType = "public" | "confidential";
export type ClientInput = {name:string;client_type:ClientType;redirect_uris:string[]};
export type ClientRow = ClientInput & {id:string;revoked_at:string|null};
export type OrganisationChoice = {id:string;name:string;role:"owner"|"admin"};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function isId(value: unknown): value is string {
  return typeof value==="string" && value.length===36 && uuid.test(value);
}
function object(value:unknown): value is Record<string,unknown>{
  return typeof value==="object" && value!==null && !Array.isArray(value);
}
function date(value:unknown): value is string{
  return typeof value==="string" && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value));
}
function callback(value:unknown): value is string{
  if(typeof value!=="string" || value.length>2048 || /[\s*\\]/.test(value))return false;
  try{
    const url=new URL(value);
    if(url.protocol!=="https:"||url.username||url.password||value.includes("#")||url.href!==value)return false;
    const names=[...url.searchParams.keys()];
    return new Set(names).size===names.length &&
      !names.some(k=>["state","code","error","error_description","error_uri"].includes(k));
  }catch{return false;}
}
function callbacks(value:unknown): value is string[] {
  return Array.isArray(value)&&value.length>=1&&value.length<=10&&
    value.every(callback)&&new Set(value).size===value.length;
}
export function registeredDeveloperClient(status:number|undefined,value:unknown,input:ClientInput):boolean{
  if(status!==201||!object(value)||Object.keys(value).length!==4||
      !isId(value.id)||value.name!==input.name||value.client_type!==input.client_type||
      !callbacks(value.redirect_uris)||value.redirect_uris.length!==input.redirect_uris.length)return false;
  return value.redirect_uris.every((uri,i)=>uri===input.redirect_uris[i]);
}
export function readDeveloperClients(value:unknown,after:string|null):{clients:ClientRow[];next_cursor:string|null}|null{
  if(!object(value)||Object.keys(value).length!==2||!Array.isArray(value.clients)||
      value.clients.length>100||(value.next_cursor!==null&&!isId(value.next_cursor)))return null;
  const clients:ClientRow[]=[];
  let previous=after?.toLowerCase()??"";
  for(const row of value.clients){
    if(!object(row)||Object.keys(row).length!==6||!isId(row.id)||
        typeof row.name!=="string"||!row.name.trim()||row.name.length>100||
        (row.client_type!=="public"&&row.client_type!=="confidential")||
        !callbacks(row.redirect_uris)||!date(row.created_at)||
        (row.revoked_at!==null&&!date(row.revoked_at)))return null;
    const id=row.id.toLowerCase();
    if(id<=previous)return null;
    previous=id;
    clients.push({id,name:row.name,client_type:row.client_type,redirect_uris:row.redirect_uris,revoked_at:row.revoked_at});
  }
  if(value.next_cursor!==null&&(clients.length!==100||value.next_cursor.toLowerCase()!==previous))return null;
  return {clients,next_cursor:value.next_cursor};
}
export function readManageableOrganisations(value:unknown):OrganisationChoice[]|null{
  if(!object(value)||!Array.isArray(value.organisations))return null;
  const choices:OrganisationChoice[]=[];
  const seen=new Set<string>();
  for(const row of value.organisations){
    if(!object(row)||!isId(row.id)||typeof row.name!=="string"||typeof row.role!=="string")return null;
    if(row.role!=="owner"&&row.role!=="admin")continue;
    const id=row.id.toLowerCase();
    if(seen.has(id))return null;
    seen.add(id);
    choices.push({id,name:row.name,role:row.role});
  }
  return choices;
}
