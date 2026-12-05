import { IdentityStatus } from "./IdentityStatus";
import { captchaFields, type RequestIdentityCaptcha } from "./captcha";
import {useState,useRef} from "react";
import {useLoginIntent} from "./login-intent";
import {supabase} from "./supabase";
import {publicPost} from "./api";
import {passwordlessEmailRequestFeedback} from "./passwordless-email-request-result";
import {verifyEmailSignInCode} from "./verify-email-sign-in-code";
export function PasswordlessSignIn({requestCaptcha}: {requestCaptcha?: RequestIdentityCaptcha} = {}){
 const [email,setEmail]=useState(""),[token,setToken]=useState(""),[sent,setSent]=useState<string|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const running=useRef(false);
 const intent=useLoginIntent();
 const disabled=busy||Boolean(intent?.active);
 async function request() {
  if (running.current || intent?.active) return;
  running.current=true; setBusy(true); setMessage("");
  const address=email.trim().toLowerCase();
  try {
   const result=await publicPost("/auth/passwordless/email",{email:address,...await captchaFields(requestCaptcha,"email-code")});
   const feedback=passwordlessEmailRequestFeedback(result);
   if (feedback.allowCode) setSent(address);
   setMessage(feedback.message);
  } catch {
   setMessage("Email delivery unavailable.");
  } finally {
   running.current=false; setBusy(false);
  }
 }
 async function verify(){
  if(!sent||running.current||intent?.active)return;
  const address=sent;
  if (intent) await intent.run("email-code", () => finishVerification(address));
  else await finishVerification(address);
 }
 async function finishVerification(address:string){
  running.current=true;setBusy(true);setMessage("");
  try{
   const failure=await verifyEmailSignInCode(supabase.auth,address,token);
   if(failure){setMessage(failure);return;}
   setToken("");setSent(null);
  }finally{running.current=false;setBusy(false)}
 }
 return <section><h2>Passwordless sign-in</h2><form onSubmit={e=>{e.preventDefault();void request()}}><label>Email<input type="email" autoComplete="email" required maxLength={254} disabled={disabled} value={email} onChange={e=>{setEmail(e.target.value);setSent(null);setToken("");}}/></label><button disabled={disabled}>Send sign-in email</button></form>{sent&&<form onSubmit={e=>{e.preventDefault();void verify()}}><label>Email code (if included in your email)<input value={token} onChange={e=>setToken(e.target.value)} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,10}" required disabled={disabled}/></label><button disabled={disabled}>Verify email code</button></form>}<IdentityStatus message={message}/></section>
}
