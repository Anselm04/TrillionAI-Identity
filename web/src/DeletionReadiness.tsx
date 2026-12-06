import {useEffect, useRef, useState} from "react";
import {api} from "./api";
import {supabase} from "./supabase";
import {RequestGeneration} from "./request-generation";

import type {ClientSessionSnapshot} from "./session-continuity";
import {readDeletionReadiness} from "./deletion-readiness-receipt";
type Readiness=NonNullable<ReturnType<typeof readDeletionReadiness>>;

/** Readiness is advisory only; the backend rechecks all deletion conditions. */
export function DeletionReadiness({session}:{session:ClientSessionSnapshot}){
 const [value,setValue]=useState<Readiness|null>(null);
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 const generation=useRef(new RequestGeneration());
 const inFlight=useRef(false);

 useEffect(()=>{
   const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
     if(event==="SIGNED_IN"||event==="SIGNED_OUT"){
       generation.current.invalidate();
       inFlight.current=false;
       setValue(null);setMessage("");setBusy(false);
     }
   });
   return ()=>{generation.current.invalidate();inFlight.current=false;subscription.unsubscribe();};
 },[]);

 async function check(){
   if(inFlight.current)return;
   inFlight.current=true;
   const ticket=generation.current.begin();
   setBusy(true);setMessage("");setValue(null);
   try{
     const r=await api("/account/deletion-readiness","GET",undefined,session);
     if(!generation.current.isCurrent(ticket))return;
     const verified=r.ok?readDeletionReadiness(r.status,r.data):null;
     if(!verified)throw Error("Deletion requirements could not be verified.");
     setValue(verified);
   }catch(e){
     if(generation.current.isCurrent(ticket))
       setMessage(e instanceof Error?e.message:"Unable to check account");
   }finally{
     if(generation.current.isCurrent(ticket)){
       inFlight.current=false;
       setBusy(false);
     }
   }
 }
 return <div>
   <button disabled={busy} onClick={()=>void check()}>Check deletion requirements</button>
   {value&&<>
     <p>{value.canRequestDeletion?"You may request deletion. Billing cancellation and password confirmation will still be checked.":"Resolve the following requirements before deleting your account."}</p>
     {value.ownershipConflicts.map(o=><p key={o.id}>Transfer ownership of {o.name} ({o.id}).</p>)}
     {value.productCleanupPending&&<p>Complete account cleanup in linked products before deleting your shared identity.</p>}
     {!value.billingConnected&&<p>Billing verification is unavailable.</p>}
     {value.storeAcknowledgementRequired&&<p>Cancel recurring subscriptions in the relevant app store.</p>}
   </>}
   {message&&<p role="status">{message}</p>}
 </div>;
}
