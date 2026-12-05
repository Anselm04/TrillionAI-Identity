import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { supabase } from "./supabase";
import { RequestGeneration } from "./request-generation";

import { clientSessionId, type ClientSessionSnapshot } from "./session-continuity";
import { readSessionInventory, type AccountSession } from "./session-inventory-receipt";

/**
 * Only the latest operation may update session rows. Authentication events
 * invalidate any in-flight work; Supabase Auth owns actual token refresh.
 */
export function SessionInventory({ session }: { session: ClientSessionSnapshot }){
  const [rows,setRows]=useState<AccountSession[]|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const operations=useRef(new RequestGeneration());
  const running=useRef(false);

  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{
      if(event==="SIGNED_OUT" || event==="SIGNED_IN"){
        operations.current.invalidate();
        running.current=false;
        setRows(null);
        setMessage("");
        setBusy(false);
      }
    });
    return ()=>{
      operations.current.invalidate();
      running.current=false;
      subscription.unsubscribe();
    };
  },[]);

  async function load(ticket:number){
    const activeId=clientSessionId(session.access_token);
    if (!activeId) {setRows(null);throw Error("Session inventory could not be verified.");}
    const result=await api("/account/sessions","GET",undefined,session);
    if(!operations.current.isCurrent(ticket))return;
    if(!result.ok){setRows(null);throw Error(result.error);}
    const accepted=readSessionInventory(result.data,activeId,result.status);
    if(!accepted){
      setRows(null);throw Error("Session inventory could not be verified.");
    }
    setRows(accepted);
  }
  async function run(fn:(ticket:number)=>Promise<void>){
    // useRef closes the same-tick double-click window before React renders.
    if(running.current)return;
    running.current=true;
    const ticket=operations.current.begin();
    setBusy(true);setMessage("");
    try{await fn(ticket);}
    catch(e){
      if(operations.current.isCurrent(ticket))
        setMessage(e instanceof Error?e.message:"Session request failed");
    }finally{
      if(operations.current.isCurrent(ticket)){
        running.current=false;
        setBusy(false);
      }
    }
  }

  return <div>
    <button disabled={busy} onClick={()=>void run(load)}>View or refresh sessions</button>
    {message&&<p role="status">{message}</p>}
    {rows?.map(row=><div className="box" key={row.id}>
      <b>{row.current_session?"Current session":row.session_kind==="connected_application"?"Connected application session":"Other session"}</b>
      <p>Created: {row.created_at ? new Date(row.created_at).toLocaleString() : "Unavailable"}</p>
      {row.last_refreshed_at && <p>Last refresh: {new Date(row.last_refreshed_at).toLocaleString()}</p>}
      {!row.current_session&&<button disabled={busy} onClick={()=>{
        if(!window.confirm("Revoke this session?"))return;
        void run(async(ticket)=>{
          const result=await api("/account/sessions/"+encodeURIComponent(row.id),"DELETE",undefined,session);
          if(!operations.current.isCurrent(ticket))return;
          if(!result.ok || result.status!==204){
            setRows(null);
            throw Error("Session revocation could not be verified. Reload sessions before trying again.");
          }
          setRows(previous=>previous?.filter(s=>s.id!==row.id)??null);
          setMessage("Session revoked.");
        });
      }}>Revoke session</button>}
    </div>)}
  </div>;
}
