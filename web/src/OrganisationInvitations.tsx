import {useState} from "react";
import {api} from "./api";
import type { ClientSessionSnapshot } from "./session-continuity";
import { acceptedInvitation, issuedInvitation } from "./invitation-receipt";
import { useScopedOperation } from "./use-scoped-operation";

export function OrganisationInvitations({session}:{session:ClientSessionSnapshot}) {
  const [org,setOrg]=useState("");
  const [email,setEmail]=useState("");
  const [role,setRole]=useState("staff");
  const [token,setToken]=useState("");
  const [issued,setIssued]=useState<{id:string;token:string;expiresAt:string;org:string}|null>(null);
  const {busy,message,setMessage,run,current}=useScopedOperation(()=>{
    setOrg("");setEmail("");setRole("staff");setToken("");setIssued(null);
  });

  return <section><h2>Organisation invitations</h2>
    <form onSubmit={event=>{event.preventDefault();void run(async ticket=>{
      const organisation = org.trim();
      setIssued(null);
      const response=await api("/v1/organisations/"+encodeURIComponent(organisation)+"/invitations",
        "POST",{email:email.trim(),role},session);
      if (!current(ticket)) return;
      if (!response.ok) throw Error(response.error);
      const receipt=issuedInvitation(response.data);
      if (!receipt) throw Error("Invitation creation status is unknown. Check existing invitations before trying again.");
      setIssued({...receipt,org:organisation});
      setMessage("Invitation created. Share the code privately with the intended recipient.");
    });}}>
      <label>Organisation ID<input required value={org} onChange={e=>setOrg(e.target.value)}/></label>
      <label>Recipient email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Role<select value={role} onChange={e=>setRole(e.target.value)}><option value="staff">Staff</option><option value="customer">Customer</option><option value="admin">Admin</option></select></label>
      <button disabled={busy}>Create invitation</button>
    </form>
    {issued&&<div>
      <label>Private invitation code<input readOnly value={issued.token}/></label>
      <p>Expires {new Date(issued.expiresAt).toLocaleString()}</p>
      <button disabled={busy} onClick={()=>void run(async ticket=>{
        const response=await api("/v1/organisations/"+encodeURIComponent(issued.org)+"/invitations/"+encodeURIComponent(issued.id),
          "DELETE",undefined,session);
        if (!current(ticket)) return;
        if (!response.ok) throw Error(response.error);
        setIssued(null);setMessage("Invitation revoked.");
      })}>Revoke invitation</button>
      <button onClick={()=>setIssued(null)}>Hide code</button>
    </div>}
    <form onSubmit={event=>{event.preventDefault();void run(async ticket=>{
      const response=await api("/v1/invitations/accept","POST",{token:token.trim()},session);
      if (!current(ticket)) return;
      if (!response.ok) throw Error(response.error);
      if (!acceptedInvitation(response.data)) throw Error("Invitation acceptance status is unknown. Check your organisations before trying again.");
      setToken("");setMessage("Invitation accepted.");
    });}}>
      <label>Invitation code<input required autoComplete="off" value={token} onChange={e=>setToken(e.target.value)}/></label>
      <button disabled={busy}>Accept invitation</button>
    </form>
    <p role="status">{message}</p>
  </section>;
}
