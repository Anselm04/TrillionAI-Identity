import { useRef, useState } from "react";
import { useScopedOperation } from "./use-scoped-operation";
import { api } from "./api";
import type { ClientSessionSnapshot } from "./session-continuity";
import {readBillingEntitlements,readCheckoutPlans,readCheckoutDestination,type Entitlements} from "./billing-entitlement-receipt";
type Plan={id:string};
export function BillingCheckout({session}:{session:ClientSessionSnapshot}){
 const [plans,setPlans]=useState<Plan[]|null>(null);
 const [entitlements,setEntitlements]=useState<Entitlements|null>(null);
 const attempts=useRef(new Map<string,string>());
 const {busy,message,run,current}=useScopedOperation(()=>{setPlans(null);setEntitlements(null);attempts.current.clear();});
 async function load(ticket:number){
  const r=await api("/account/billing/plans","GET",undefined,session);
  if(!current(ticket))return;
  const verified=r.ok?readCheckoutPlans(r.status,r.data):null;
  setPlans(verified);
  if(!verified)throw Error("Available plans could not be verified.");
 }
 async function loadEntitlements(ticket:number){
  const r=await api("/account/entitlements","GET",undefined,session);
  if(!current(ticket))return;
  const verified=r.ok?readBillingEntitlements(r.status,r.data):null;
  setEntitlements(verified);
  if(!verified)throw Error("Subscription access could not be verified.");
 }
 async function checkout(ticket:number,plan:string){
  let attempt=attempts.current.get(plan);
  if(!attempt){attempt=crypto.randomUUID();attempts.current.set(plan,attempt);}
  const r=await api<{url:string}>("/account/billing/checkout","POST",{plan,attempt},session);
  if(!current(ticket))return;
  if(!r.ok)throw Error(r.error);
  const url=readCheckoutDestination(r.status,r.data);
  if(!url)throw Error("Checkout could not be verified.");
  window.location.assign(url.href);
 }
 return <div>
  <button disabled={busy} onClick={()=>void run(loadEntitlements)}>Check subscription access</button>
  {entitlements&&<><p>{entitlements.active?"Subscription access active":"No current paid access"}</p>{entitlements.grants.map(g=><p key={g.subscriptionId}>{g.plan}: access until {new Date(g.accessUntil).toLocaleString()}</p>)}</>}
  <button disabled={busy} onClick={()=>void run(load)}>View available plans</button>
  {plans?.length===0&&<p>No subscription plans are currently configured.</p>}
  {plans?.map(p=><div className="box" key={p.id}><b>{p.id}</b><p>Review the price and recurring payment terms on Stripe before purchase.</p><button disabled={busy} onClick={()=>void run(ticket=>checkout(ticket,p.id))}>Continue to checkout</button></div>)}
  {message&&<p role="status">{message}</p>}
 </div>;
}
