import {useEffect,useId,useState} from "react";
import type {ApiResult} from "./api";
import {IdentityStatus} from "./IdentityStatus";
import {supportGrant,supportReceiptStatus,supportReference,supportSnapshot} from "./support-view";
import {useScopedOperation} from "./use-scoped-operation";

type Grant = NonNullable<ReturnType<typeof supportGrant>>;

export function CustomerSupportConsent({open,revoke}: {
  open:()=>Promise<ApiResult>; revoke:()=>Promise<ApiResult>;
}) {
  const heading=useId();
  const [agreed,setAgreed]=useState(false);
  const [grant,setGrant]=useState<Grant|null>(null);
  const operation=useScopedOperation(()=>{setGrant(null);setAgreed(false);});
  useEffect(()=>{
    if(!grant)return;
    const timeout=setTimeout(()=>{
      setGrant(null);
      operation.setMessage("Support reference expired.");
    },Math.max(0,grant.expiresAt-Date.now()));
    return ()=>clearTimeout(timeout);
  },[grant]);

  function grantAccess(){
    if(!agreed)return;
    void operation.run(async ticket=>{
      let result:ApiResult|null=null;
      try{result=await open();}catch{/* only fixed messages leave this component */}
      if(!operation.current(ticket))return;
      const confirmed=result?.ok&&supportReceiptStatus("grant",result.status)?supportGrant(result.data):null;
      setGrant(confirmed);
      setAgreed(false);
      operation.setMessage(confirmed?"Read-only support is available until the time shown.":"Could not confirm support consent.");
    });
  }
  function revokeAccess(){
    void operation.run(async ticket=>{
      let result:ApiResult|null=null;
      try{result=await revoke();}catch{/* do not claim revocation */}
      if(!operation.current(ticket))return;
      if(result?.ok&&supportReceiptStatus("revoke",result.status)){setGrant(null);setAgreed(false);operation.setMessage("Read-only support revoked.");}
      else operation.setMessage("Could not confirm revocation. Try again, or sign out to end this session.");
    });
  }
  return <section aria-labelledby={heading} aria-busy={operation.busy}>
    <h2 id={heading}>Read-only account support</h2>
    <p>Support can check whether your email and authenticator are verified. This does not let anyone sign in as you.</p>
    <label><input type="checkbox" disabled={operation.busy} checked={agreed}
      onChange={event=>setAgreed(event.target.checked)}/> I allow this read-only check for up to ten minutes.</label>
    <button type="button" disabled={!agreed||operation.busy} onClick={grantAccess}>Allow read-only support</button>
    <button type="button" disabled={operation.busy} onClick={revokeAccess}>Revoke read-only support</button>
    {grant&&<><label>Private support reference<input readOnly value={grant.id}/></label>
      <p>Share only with your support owner. Expires {new Date(grant.expiresAt).toLocaleTimeString()}.</p></>}
    <IdentityStatus message={operation.message}/>
  </section>;
}

export function OwnerSupportView({load}:{load:(id:string)=>Promise<ApiResult>}) {
  const heading=useId();
  const [input,setInput]=useState("");
  const [configured,setConfigured]=useState<boolean|null>(null);
  const operation=useScopedOperation(()=>{setInput("");setConfigured(null);});
  function review(){
    const id=supportReference(input);
    if(!id){setConfigured(null);operation.setMessage("Enter the customer's support reference.");return;}
    void operation.run(async ticket=>{
      setInput("");setConfigured(null);
      let result:ApiResult|null=null;
      try{result=await load(id);}catch{/* keep results private and fixed */}
      if(!operation.current(ticket))return;
      const view=result?.ok&&supportReceiptStatus("read",result.status)?supportSnapshot(result.data):null;
      if(view){setConfigured(view.authenticatorConfigured);operation.setMessage("Read-only status loaded.");}
      else operation.setMessage(result && !result.ok && result.status===401
        ? "Verify private owner access again." : "Could not confirm a current support view.");
    });
  }
  return <section aria-labelledby={heading} aria-busy={operation.busy}>
    <h2 id={heading}>Read-only support review</h2>
    <form onSubmit={event=>{event.preventDefault();review();}}>
      <label>Customer support reference<input value={input} required autoComplete="off"
        maxLength={36} disabled={operation.busy} onChange={event=>{setInput(event.target.value);setConfigured(null);}}/></label>
      <button type="submit" disabled={operation.busy}>Check read-only support view</button>
    </form>
    <button type="button" onClick={operation.invalidate}>Clear support result</button>
    <IdentityStatus message={operation.message}/>
    {configured!==null&&<ul><li>Email verified</li>
      <li>{configured?"Verified authenticator configured":"No verified authenticator configured"}</li></ul>}
  </section>;
}
