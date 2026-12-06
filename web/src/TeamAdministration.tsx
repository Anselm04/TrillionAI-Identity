import { useState, type ReactNode } from "react";
import { api } from "./api";
import type { ClientSessionSnapshot } from "./session-continuity";
import { useScopedOperation } from "./use-scoped-operation";
import {
  confirmedTeamCreation, confirmedTeamMutation, readTeamMembers, readTeamOrganisations, teamRole,
  type TeamMember, type TeamOrganisation, type TeamRole, type TeamStatus,
} from "./team-admin-receipt";

export function TeamAdministration({session,renderDomainReview}:{
  session:ClientSessionSnapshot; renderDomainReview?:(orgId:string)=>ReactNode;
}){
 const [orgs,setOrgs]=useState<TeamOrganisation[]>([]),[selected,setSelected]=useState<TeamOrganisation|null>(null);
 const [members,setMembers]=useState<TeamMember[]>([]),[cursor,setCursor]=useState<string|null>(null),[name,setName]=useState("");
 function clearMembers(){setMembers([]);setCursor(null);}
 const {busy,message,setMessage,run,current,invalidate}=useScopedOperation(()=>{
  setOrgs([]);setSelected(null);clearMembers();setName("");
 });
 async function loadOrgs(ticket:number){
  const r=await api("/v1/organisations","GET",undefined,session);
  if(!current(ticket))return;
  const page=r.ok?readTeamOrganisations(r.data):null;
  setOrgs(page??[]);setSelected(null);clearMembers();
  if(!page)throw Error("The organisation list could not be verified.");
 }
 const memberPath=(org:TeamOrganisation)=>"/v1/organisations/"+encodeURIComponent(org.id)+"/members";
 async function loadMembers(ticket:number,org:TeamOrganisation,after:string|null=null){
  const r=await api(memberPath(org)+(after?"?after="+encodeURIComponent(after):""),"GET",undefined,session);
  if(!current(ticket))return;
  const page=r.ok?readTeamMembers(r.data,after):null;
  if(!page){clearMembers();throw Error("The member list could not be verified. Refresh it before trying again.");}
  setMembers(old=>after?[...old,...page.members]:page.members);
  setCursor(page.next_cursor);
 }
 async function change(ticket:number,org:TeamOrganisation,m:TeamMember,role:TeamRole,status:TeamStatus,remove=false){
  const r=await api(memberPath(org)+"/"+encodeURIComponent(m.user_id),remove?"DELETE":"PATCH",remove?undefined:{role,status},session);
  if(!current(ticket))return;
  clearMembers();
  if(!r.ok||!confirmedTeamMutation(r.status))throw Error("The membership change could not be confirmed. Refresh the member list before trying again.");
  await loadMembers(ticket,org);
  if(current(ticket))setMessage(remove?"Member removed.":"Membership updated.");
 }
 async function create(ticket:number,requestedName:string){
  const r=await api("/v1/organisations","POST",{name:requestedName},session);
  if(!current(ticket))return;
  if(!r.ok||!confirmedTeamCreation(r.status,r.data,requestedName)){
   setOrgs([]);setSelected(null);clearMembers();
   throw Error("Organisation creation could not be confirmed. Refresh organisations before trying again.");
  }
  setName("");
  await loadOrgs(ticket);
  if(current(ticket))setMessage("Organisation created.");
 }
 return <section><h2>Team administration</h2>
 <form onSubmit={e=>{e.preventDefault();const requested=name.trim();if(requested)void run(ticket=>create(ticket,requested));}}><label>New organisation name<input required maxLength={200} disabled={busy} value={name} onChange={e=>setName(e.target.value)}/></label><button disabled={busy}>Create organisation</button></form>
 <button disabled={busy} onClick={()=>void run(loadOrgs)}>Refresh organisations</button>
 <label>Organisation<select disabled={busy} value={selected?.id??""} onChange={e=>{
  const org=orgs.find(o=>o.id===e.target.value)??null;
  invalidate();setOrgs(orgs);setSelected(org);
  if(org&&org.role!=="customer")void run(ticket=>loadMembers(ticket,org));
 }}><option value="">Select organisation</option>{orgs.map(o=><option key={o.id} value={o.id}>{o.name} ({o.role})</option>)}</select></label>
 {selected&&<p>Organisation ID: {selected.id}</p>}
 {selected?.role==="owner"&&renderDomainReview?.(selected.id)}
 {selected&&selected.role!=="customer"&&<button disabled={busy} onClick={()=>void run(ticket=>loadMembers(ticket,selected))}>Refresh members</button>}
 {selected&&members.map(m=>{
  const manage=selected.role==="owner"||(selected.role==="admin"&&["staff","customer"].includes(m.role));
  return <div key={m.user_id} className="box"><p>{m.user_id} — {m.role} — {m.status}</p>
   {manage&&m.status!=="invited"&&<><label>Role<select disabled={busy} value={m.role} onChange={e=>{
    const role=e.target.value;if(teamRole(role)&&window.confirm("Change member role?"))void run(ticket=>change(ticket,selected,m,role,m.status));
   }}>{(selected.role==="owner"?["owner","admin","staff","customer"]:["staff","customer"]).map(r=><option key={r}>{r}</option>)}</select></label>
   <button disabled={busy} onClick={()=>void run(ticket=>change(ticket,selected,m,m.role,m.status==="active"?"suspended":"active"))}>{m.status==="active"?"Suspend":"Reactivate"}</button></>}
   {manage&&<button disabled={busy} onClick={()=>{if(window.confirm("Remove this member?"))void run(ticket=>change(ticket,selected,m,m.role,m.status,true));}}>Remove</button>}
  </div>;
 })}
 {selected&&cursor&&<button disabled={busy} onClick={()=>void run(ticket=>loadMembers(ticket,selected,cursor))}>Load more members</button>}
 {message&&<p role="status">{message}</p>}</section>;
}
