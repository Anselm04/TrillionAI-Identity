import { ServiceCredentials } from "./ServiceCredentials";
import {useScopedOperation} from "./use-scoped-operation";
import {useState} from "react";
import {api} from "./api";
import type {ClientSessionSnapshot} from "./session-continuity";
import {
  readDeveloperClients, readManageableOrganisations, registeredDeveloperClient,
  type ClientInput, type ClientRow, type ClientType, type OrganisationChoice,
} from "./developer-client-receipt";

export function DeveloperApplications({session}:{session:ClientSessionSnapshot}){
 const [orgs,setOrgs]=useState<OrganisationChoice[]>([]),[org,setOrg]=useState(""),[clients,setClients]=useState<ClientRow[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [name,setName]=useState(""),[redirects,setRedirects]=useState(""),[kind,setKind]=useState<ClientType>("public");
 const path=(id:string)=>"/v1/organisations/"+encodeURIComponent(id)+"/clients";
 const {busy,message,setMessage,run,current,invalidate}=useScopedOperation(()=>{setOrgs([]);setOrg("");setClients([]);setCursor(null);setName("");setRedirects("");setKind("public");});

 async function load(ticket:number,id:string,after:string|null=null){
  const r=await api(path(id)+(after?"?after="+encodeURIComponent(after):""),"GET",undefined,session);
  if(!current(ticket))return;
  const page=r.ok?readDeveloperClients(r.data,after):null;
  if(!page){setClients([]);setCursor(null);throw Error("Application registry could not be verified. Refresh the organisation before trying again.");}
  setClients(old=>after?[...old,...page.clients]:page.clients);
  setCursor(page.next_cursor);
 }

 async function refreshOrganisations(ticket:number){
  const r=await api("/v1/organisations","GET",undefined,session);
  if(!current(ticket))return;
  const choices=r.ok?readManageableOrganisations(r.data):null;
  setOrgs(choices??[]);setOrg("");setClients([]);setCursor(null);
  if(!choices)throw Error("The organisation list could not be verified.");
 }

 async function register(ticket:number,selected:string,input:ClientInput){
  const r=await api(path(selected),"POST",input,session);
  if(!current(ticket))return;
  if(!r.ok)throw Error(r.error);
  if(!registeredDeveloperClient(r.status,r.data,input)){
   setClients([]);setCursor(null);
   throw Error("Registration status is unknown. Refresh the application registry before trying again.");
  }
  setName("");setRedirects("");
  setMessage("Application registered");
  await load(ticket,selected);
 }

 async function revoke(ticket:number,selected:string,clientId:string){
  const r=await api(path(selected)+"/"+encodeURIComponent(clientId),"DELETE",undefined,session);
  if(!current(ticket))return;
  if(!r.ok||r.status!==204){
   setClients([]);setCursor(null);
   throw Error("Revocation could not be verified. Refresh the application registry before trying again.");
  }
  setClients(old=>old.filter(row=>row.id!==clientId));
  await load(ticket,selected);
  if(current(ticket))setMessage("Application registration revoked.");
 }

 return <section><h2>Developer applications</h2><p>Manage application registration metadata. OAuth sign-in is not yet available through this registry.</p>
 <button disabled={busy} onClick={()=>void run(refreshOrganisations)}>Refresh organisations</button>
 <label>Organisation<select disabled={busy} value={org} onChange={e=>{const id=e.target.value;invalidate();setOrgs(orgs);setOrg(id);if(id)void run(ticket=>load(ticket,id))}}><option value="">Select organisation</option>{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
 {org&&<><button type="button" disabled={busy} onClick={()=>void run(ticket=>load(ticket,org))}>Refresh application registry</button>
 <form onSubmit={e=>{e.preventDefault();
  const input:ClientInput={name:name.trim(),client_type:kind,redirect_uris:redirects.split(/\r?\n/).map(v=>v.trim()).filter(Boolean)};
  void run(ticket=>register(ticket,org,input));
 }}>
 <label>Application name<input required maxLength={100} disabled={busy} value={name} onChange={e=>setName(e.target.value)}/></label>
 <label>Client type<select disabled={busy} value={kind} onChange={e=>setKind(e.target.value==="confidential"?"confidential":"public")}><option value="public">Public</option><option value="confidential">Confidential</option></select></label>
 <label>HTTPS callback URLs (one per line)<textarea required disabled={busy} value={redirects} onChange={e=>setRedirects(e.target.value)}/></label><button disabled={busy}>Register application</button></form>
 {clients.map(c=><div className="box" key={c.id}><h3>{c.name}</h3><p>Registry ID: {c.id}</p><p>{c.client_type} — {c.revoked_at?"Revoked":"Registered"}</p>{c.redirect_uris.map(uri=><p key={uri}>{uri}</p>)}{c.client_type==="confidential"&&!c.revoked_at&&<ServiceCredentials key={org+":"+c.id} organisationId={org} clientId={c.id} session={session}/>}{!c.revoked_at&&<button disabled={busy} onClick={()=>{if(window.confirm("Revoke this application registration?"))void run(ticket=>revoke(ticket,org,c.id))}}>Revoke registration</button>}</div>)}
 {cursor&&<button disabled={busy} onClick={()=>void run(ticket=>load(ticket,org,cursor))}>Load more</button>}</>}
 <p role="status">{message}</p></section>;
}
