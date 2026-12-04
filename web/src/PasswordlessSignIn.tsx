import {useState,useRef} from "react";
import {supabase} from "./supabase";
import {publicPost} from "./api";
import {verifyEmailSignInCode} from "./verify-email-sign-in-code";
export function PasswordlessSignIn(){
 const [email,setEmail]=useState(""),[token,setToken]=useState(""),[sent,setSent]=useState<string|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const running=useRef(false);
 async function request(){if(running.current)return;running.current=true;setBusy(true);setMessage("");const address=email.trim().toLowerCase();try{const result=await publicPost("/auth/passwordless/email",{email:address});if(!result.ok && result.status===429){setMessage("Too many requests. Try again later.");return;}if(!result.ok){setMessage("Email delivery unavailable. Try again later.");return;}setSent(address);setMessage("If eligible, check your email for the sign-in code.");}catch{setMessage("Email delivery unavailable.");}finally{running.current=false;setBusy(false)}}
 async function verify(){
  if(!sent||running.current)return;
  running.current=true;setBusy(true);setMessage("");
  try{
   const failure=await verifyEmailSignInCode(supabase.auth,sent,token);
   if(failure){setMessage(failure);return;}
   setToken("");setSent(null);
  }finally{running.current=false;setBusy(false)}
 }
 return <section><h2>Passwordless sign-in</h2><form onSubmit={e=>{e.preventDefault();void request()}}><label>Email<input type="email" autoComplete="email" required maxLength={254} disabled={busy} value={email} onChange={e=>{setEmail(e.target.value);setSent(null);setToken("");}}/></label><button disabled={busy}>Send sign-in email</button></form>{sent&&<form onSubmit={e=>{e.preventDefault();void verify()}}><label>Email code (if included in your email)<input value={token} onChange={e=>setToken(e.target.value)} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,10}" required disabled={busy}/></label><button disabled={busy}>Verify email code</button></form>}{message&&<p role="status">{message}</p>}</section>
}
