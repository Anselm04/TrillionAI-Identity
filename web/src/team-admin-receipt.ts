const roles = ["owner", "admin", "staff", "customer"] as const;
const statuses = ["active", "invited", "suspended"] as const;
export type TeamRole = typeof roles[number];
export type TeamStatus = typeof statuses[number];
export type TeamOrganisation = {id:string; name:string; role:TeamRole};
export type TeamMember = {user_id:string; role:TeamRole; status:TeamStatus};

function object(value:unknown, keys:number):value is Record<string,unknown>{
  return !!value && typeof value==="object" && !Array.isArray(value) && Object.keys(value).length===keys;
}
function id(value:unknown):value is string{
  return typeof value==="string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}
function name(value:unknown):value is string{
  return typeof value==="string"&&value.trim().length>0&&value.length<=200;
}
export function teamRole(value:unknown):value is TeamRole{
  return roles.some(role=>role===value);
}
function teamStatus(value:unknown):value is TeamStatus{
  return statuses.some(status=>status===value);
}
export function readTeamOrganisations(data:unknown):TeamOrganisation[]|null{
  if(!object(data,1)||!Array.isArray(data.organisations))return null;
  const rows:TeamOrganisation[]=[];
  const seen=new Set<string>();
  for(const row of data.organisations){
    if(!object(row,3)||!id(row.id)||!name(row.name)||!teamRole(row.role))return null;
    const key=row.id.toLowerCase();
    if(seen.has(key))return null;
    seen.add(key);
    rows.push({id:key,name:row.name,role:row.role});
  }
  return rows;
}
export function readTeamMembers(data:unknown,after:string|null){
  if(!object(data,2)||!Array.isArray(data.members)||data.members.length>100||
      (data.next_cursor!==null&&!id(data.next_cursor)))return null;
  const members:TeamMember[]=[];
  let previous=after?.toLowerCase()??"";
  for(const row of data.members){
    if(!object(row,4)||!id(row.user_id)||!teamRole(row.role)||!teamStatus(row.status)||
       typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at)))return null;
    const key=row.user_id.toLowerCase();
    if(key<=previous)return null;
    previous=key;
    members.push({user_id:key,role:row.role,status:row.status});
  }
  if(data.next_cursor!==null&&(members.length!==100||data.next_cursor.toLowerCase()!==previous))return null;
  return {members,next_cursor:data.next_cursor};
}
export function confirmedTeamCreation(status:number|undefined,data:unknown,expectedName:string){
  return status===201&&object(data,2)&&data.role==="owner"&&object(data.organisation,2)&&
    id(data.organisation.id)&&data.organisation.name===expectedName;
}
export function confirmedTeamMutation(status:number|undefined){
  return status===204;
}
