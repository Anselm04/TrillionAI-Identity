import {useScopedOperation} from "./use-scoped-operation";
import {useState} from "react";
import {api} from "./api";
import {parseOneTimeServiceKey,readServiceCredentialPage,serviceCredentialRevocationConfirmed} from "./service-key-receipt";
import type {ClientSessionSnapshot} from "./session-continuity";

type Credential={id:string;name:string;secret_hint:string;scopes:string[];expires_at:string;revoked_at:string|null};
export function ServiceCredentials({organisationId,clientId,session}:{organisationId:string;clientId:string;session:ClientSessionSnapshot}){
 const [items,setItems]=useState<Credential[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [name,setName]=useState(""),[days,setDays]=useState(30),[issued,setIssued]=useState<string|null>(null);
 const {busy,message,run,current}=useScopedOperation(()=>{setItems([]);setCursor(null);setName("");setDays(30);setIssued(null);});
 const path="/v1/organisations/"+encodeURIComponent(organisationId)+"/clients/"+encodeURIComponent(clientId)+"/credentials";
 async function load(ticket:number,after:string|null=null){
  const result=await api(path+(after?"?after="+encodeURIComponent(after):""),"GET",undefined,session);
  if(!current(ticket))return;
  const page=result.ok?readServiceCredentialPage(result.status,result.data,after):null;
  if(!page){
   setItems([]);setCursor(null);
   throw Error("Credential inventory could not be verified. Reload the list before trying again.");
  }
  setItems(previous=>after?[...previous,...page.credentials]:page.credentials);
  setCursor(page.next_cursor);
 }
 async function create(ticket:number){
  const expectedName=name.trim();
  if(!expectedName)throw Error("Enter a credential name");
  setIssued(null);
  const result=await api(path,"POST",{name:expectedName,expires_in_days:days,scopes:["identity:service:read"]},session);
  if(!current(ticket))return;
  if(!result.ok)throw Error(result.error);
  const secret=result.status===201?parseOneTimeServiceKey(result.data,expectedName):null;
  if(!secret)throw Error("Credential creation status is unknown. Check the credential list before trying again.");
  setIssued(secret);setName("");
  await load(ticket);
 }
 async function revoke(ticket:number,id:string){
  const result=await api(path+"/"+encodeURIComponent(id),"DELETE",undefined,session);
  if(!current(ticket))return;
  setIssued(null);
  if(!result.ok||!serviceCredentialRevocationConfirmed(result.status)){
   setItems([]);setCursor(null);
   throw Error("Credential revocation could not be verified. Reload the list before trying again.");
  }
  await load(ticket);
 }
 return <section>
  <h4>Server-to-server credentials</h4>
  <p>Only for confidential server applications. These are opaque service keys, not OAuth client secrets or OAuth access tokens.</p>
  <button disabled={busy} onClick={()=>void run(ticket=>load(ticket))}>Load credentials</button>
  <form onSubmit={e=>{e.preventDefault();void run(create)}}>
   <label>Credential name<input value={name} required maxLength={100} disabled={busy} onChange={e=>setName(e.target.value)}/></label>
   <label>Expires after (days)<input type="number" min={1} max={90} value={days} disabled={busy} onChange={e=>setDays(Number(e.target.value))}/></label>
   <button disabled={busy}>Generate service credential</button>
  </form>
  {issued&&<div className="box" role="status">
   <p><strong>Copy this key now. It cannot be retrieved again.</strong> Store it only on a trusted server.</p>
   <label>One-time service credential<input readOnly value={issued} autoComplete="off" spellCheck={false}/></label>
   <button onClick={()=>setIssued(null)}>I've saved the key — hide it</button>
  </div>}
  {items.map(item=><div className="box" key={item.id}>
   <p>{item.name} ({item.secret_hint}…)</p>
   <p>Expires: {new Date(item.expires_at).toLocaleString()} · {item.revoked_at?"Revoked":"Not revoked"}</p>
   {!item.revoked_at&&<button disabled={busy} onClick={()=>{if(window.confirm("Immediately revoke this credential?"))void run(ticket=>revoke(ticket,item.id))}}>Revoke credential</button>}
  </div>)}
  {cursor&&<button disabled={busy} onClick={()=>void run(ticket=>load(ticket,cursor))}>Load more credentials</button>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
