import { IdentityStatus } from "./IdentityStatus";
import { confirmScopedSignOut } from "./confirmed-session-sign-out";
import { captchaFields, type RequestIdentityCaptcha } from "./captcha";
import { validateNewPassword } from "./validation";
import { PasswordField } from "./vendor/supabase/password-field";
import { createIdentityAuth, createPasswordRecovery, type PasswordRecovery } from "./identity-auth-client";
import { IdentityAuth, IdentityPasswordRecovery } from "./IdentityAuth";
import { OAuthConsent } from "./OAuthConsent";
import { clientSessionId, presentedLoginReplaced, sameClientSession } from "./session-continuity";
import { BrowserSignInPreference } from "./BrowserSignInPreference";
import { EmailLinkSignIn } from "./EmailLinkSignIn";
import { PasswordlessSignIn } from "./PasswordlessSignIn";
import { SignupWaitlist } from "./SignupWaitlist";
import { RecoveryReview } from "./RecoveryReview";
import { OwnerWaitlistReview } from "./OwnerWaitlistReview";
import { ownerWaitlistPagePath } from "./owner-waitlist-page";
import { OwnerCustomerSuspension } from "./OwnerCustomerSuspension";
import { OwnerCustomerLookup } from "./OwnerCustomerLookup";
import { CustomerSupportConsent, OwnerSupportView } from "./CustomerSupportView";
import { showOwnerCustomerLookup } from "./owner-customer-lookup";
import { ProfileEditor } from "./ProfileEditor";
import { CommunicationPreferences } from "./CommunicationPreferences";
import { ConnectedAccounts } from "./ConnectedAccounts";
import { readAuthenticatorCode } from "./authenticator-code-form";
import { chooseVerifiedTotpFactor, mayEnrollBackupTotp, verifiedTotpFactorIds } from "./mfa-factor-selection";
import { DeveloperApplications } from "./DeveloperApplications";
import { SessionInventory } from "./SessionInventory";
import { DeletionReadiness } from "./DeletionReadiness";
import { BillingCheckout } from "./BillingCheckout";
import { readAccountSubscriptions, type Subscription } from "./subscription-list-receipt";
import { TeamAdministration } from "./TeamAdministration";
import { DomainJoinIntake, DomainJoinReview } from "./DomainJoin";
import { domainJoinPagePath } from "./domain-join-page";
import { OrganisationInvitations } from "./OrganisationInvitations";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { observeBrowserSession } from "./observe-browser-session";
import { api, publicPost } from "./api";
import { RequestGeneration } from "./request-generation";
import { RecordedPasswordSignIns } from "./RecordedPasswordSignIns";
import { readRecoveryCallback } from "./recovery-callback";
import { createPasskeyEnrollment, passkeyBrowserEnabled } from "./passkey-context";
import {createPasskeyInventory, type PasskeyRow} from "./passkey-inventory";
import { AccountOperationGate } from "./account-operation-gate";
import { readAccountAccess, type AccountAccessProfile } from "./account-access-receipt";
import { receivedOwnAccountExport } from "./account-export-receipt";
import { confirmedAccountMutation, confirmedSubscriptionAccess } from "./account-mutation-receipt";
import { safeNextPath } from "./vendor/supabase/safe-next-path";
const verificationUrl = new URL("/verified", window.location.origin).href;
const recoveryUrl = new URL("/reset", window.location.origin).href;
const embeddedAuth = createIdentityAuth({ supabase, verificationUrl, recoveryUrl });
const enrollPasskey = createPasskeyEnrollment(supabase.auth);
const passkeysAllowed = passkeyBrowserEnabled(import.meta.env.VITE_IDENTITY_PASSKEY_ORIGIN, {
  origin: window.location.origin,
  isSecureContext: window.isSecureContext,
  hasPublicKeyCredential: typeof window.PublicKeyCredential === "function",
  hasCredentialCreate: typeof navigator.credentials?.create === "function",
  hasCredentialGet: typeof navigator.credentials?.get === "function",
});
const recoveryCallback = readRecoveryCallback(new URL(window.location.href));
if (recoveryCallback) {
  window.history.replaceState(window.history.state, "", recoveryCallback.cleanPath);
}
let pendingRecoveryToken = recoveryCallback?.token ?? null;

type Profile = AccountAccessProfile;

function AuthenticatorCodeInput({label,busy}:{label:string;busy:boolean}) {
  return <label>{label}<input name="authenticatorCode" type="text" inputMode="numeric"
    autoComplete="one-time-code" spellCheck={false} disabled={busy} required/></label>;
}
export default function App({requestCaptcha}: {requestCaptcha?: RequestIdentityCaptcha} = {}){
  const [session,setSession]=useState<Session|null>(null);
  const connectedAccountKey = session && clientSessionId(session.access_token);
  const loadConnectedAccounts = useCallback(() => {
    if (!session) return Promise.reject(Error("The authentication session changed."));
    return embeddedAuth.listConnectedAccounts(session);
  }, [session]);
  const [ready,setReady]=useState(false);
  const [showRecoveryLink, setShowRecoveryLink] = useState(Boolean(recoveryCallback));
  const [openingRecovery, setOpeningRecovery] = useState(false);
  const [recoveryLinkError, setRecoveryLinkError] = useState(Boolean(recoveryCallback && !recoveryCallback.token));
  const [password,setPassword]=useState("");
  const [currentPassword,setCurrentPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [notice,setNotice]=useState<{text:string;tone:"error"|"warning"|"success"}>({text:"",tone:"error"});
  function setMessage(text:string,tone:"error"|"warning"|"success"="error"){
    setNotice({text,tone});
  }
  const [busy,setBusy]=useState(false);
  const [recovery,setRecovery]=useState<PasswordRecovery|null>(null);
  const [mode,setMode]=useState<"normal"|"recover">("normal");
  const [profile,setProfile]=useState<Profile|null>(null);
  const [factor,setFactor]=useState<string|null>(null);
  const [factorIds,setFactorIds]=useState<string[]>([]);
  const [assurance,setAssurance]=useState<"aal1"|"aal2"|null>(null);
  const [mfaPending,setMfaPending]=useState(false);
  const mfaHeading=useRef<HTMLHeadingElement>(null);
  const [focusAfterPasswordSignIn,setFocusAfterPasswordSignIn]=useState<string|null>(null);
  useEffect(()=>{
    if(!mfaPending || !mfaHeading.current || !session || !connectedAccountKey ||
      focusAfterPasswordSignIn!==session.user.id+":"+connectedAccountKey)return;
    setFocusAfterPasswordSignIn(null);
    // Only the originating sign-in can move lost focus. A shared session
    // event in another tab must not move it, even if that tab reports focus.
    if(document.hasFocus() && document.activeElement===document.body)mfaHeading.current.focus();
  },[mfaPending,session?.user.id,connectedAccountKey,focusAfterPasswordSignIn,mode,showRecoveryLink]);
  const [enrolling,setEnrolling]=useState<{id:string;qr:string;secret:string}|null>(null);
  const [subscriptions,setSubscriptions]=useState<Subscription[]|null>(null);
  const [passkeyRows,setPasskeyRows]=useState<PasskeyRow[]|null>(null);
  const [sessionInventoryRevision,setSessionInventoryRevision]=useState(0);
  const accountReload=useRef(new RequestGeneration());
  const accountOperations=useRef(new AccountOperationGate());
  const observedLogin=useRef<Session|null>(null);
  const loginGeneration=useRef(0);
  const pendingPasskeyEnrollment=useRef<AbortController|null>(null);
  const subscriptionsReload=useRef(new RequestGeneration());
  useEffect(()=>{
    const stop=observeBrowserSession<AuthChangeEvent, Session>(listener=>{
      const {data:{subscription}}=supabase.auth.onAuthStateChange(listener);
      return ()=>subscription.unsubscribe();
    }, (event,current)=>{
      const replaced=presentedLoginReplaced(observedLogin.current,current);
      if (current && !sameClientSession(observedLogin.current,current)) loginGeneration.current++;
      observedLogin.current=current;
      setReady(true);
      if(replaced || event==="SIGNED_OUT" || event==="SIGNED_IN"){
        pendingPasskeyEnrollment.current?.abort();
        setPasskeyRows(null);
        accountReload.current.invalidate();
        accountOperations.current.invalidate();
        subscriptionsReload.current.invalidate();
        setBusy(false);
        setProfile(null);
        setSubscriptions(null);
      }
      setSession(current);
      if(replaced || event==="SIGNED_OUT"){
        setRecovery(null);setFocusAfterPasswordSignIn(null);setFactor(null);setFactorIds([]);
        setAssurance(null);setMfaPending(false);setEnrolling(null);setPassword("");
        setCurrentPassword("");setConfirm("");setMessage("");setMode("normal");
      }
      if(event==="PASSWORD_RECOVERY" && current){
        setRecovery(createPasswordRecovery(supabase,current));
        setMode("recover");
      }
    });
    return ()=>{
      pendingPasskeyEnrollment.current?.abort();
      accountReload.current.invalidate();
      accountOperations.current.invalidate();
      subscriptionsReload.current.invalidate();
      stop();
    };
  },[]);
  async function reload(){
    const ticket=accountReload.current.begin();
    const expected=session;
    if (!expected) return;
    setMessage("");
    const [me, aal, factors]=await Promise.all([
      api("/me","GET",undefined,expected),
      embeddedAuth.mfa.assurance(),
      embeddedAuth.mfa.listFactors()
    ]);
    if(!accountReload.current.isCurrent(ticket))return;
    if(!me.ok){setProfile(null);setMfaPending(false);setMessage(me.error);return;}
    const access=readAccountAccess(me.data,expected.user.id);
    if(!access){
      setProfile(null);setMfaPending(false);setMessage("Account access could not be verified. Please retry.");return;
    }
    if(aal.error || factors.error){setProfile(null);setMfaPending(false);setMessage("Account security check unavailable. Please retry.");return;}
    const ids = verifiedTotpFactorIds(factors.data?.totp ?? []);
    const factorId = chooseVerifiedTotpFactor(ids, factor);
    const currentLevel = aal.data?.currentLevel === "aal2" ? "aal2" : "aal1";
    setFactorIds(ids);
    setFactor(factorId);
    setAssurance(currentLevel);
    const pending = Boolean(factorId && (currentLevel !== "aal2" ||
      (access.kind === "mfa" && ids.includes(access.factorId))));
    setMfaPending(pending);
    if(pending){setProfile(null);return;}
    if(access.kind==="mfa"){
      setProfile(null);setMessage("Account security check unavailable. Please retry.");return;
    }
    setProfile(access.profile);
    const next = new URLSearchParams(window.location.search).get("next");
    if(next && window.location.pathname === "/") {
      const destination = safeNextPath(next, "/", window.location.origin);
      if(destination !== "/" && destination !== window.location.pathname + window.location.search + window.location.hash) window.location.replace(destination);
    }
  }
  useEffect(()=>{if(session?.access_token && mode!=="recover"){void reload();}},[session?.access_token,mode]);
  async function submit(fn:(current:()=>boolean)=>Promise<void>){
    const ticket=accountOperations.current.begin();
    if(ticket===null)return;
    const current=()=>accountOperations.current.current(ticket);
    setBusy(true);setMessage("");
    try{await fn(current);}
    catch(e){if(current())setMessage(e instanceof Error?e.message:"Request failed");}
    finally{if(accountOperations.current.finish(ticket))setBusy(false);}
  }
  async function signOut(scope:"local"|"global"|"others"="local"){await submit(async current=>{
    const started=session;
    if(scope==="local"){
      const {error}=await supabase.auth.signOut({scope});
      if(error)throw Error(error.message);
      if(current())setProfile(null);
      return;
    }
    if(!started)return;
    const outcome=await confirmScopedSignOut({
      scope,isCurrent:current,
      request:async requested=>{
        const result=await api("/auth/logout","POST",{scope:requested},started);
        if(!result.ok)throw Error("The requested sign-out could not be confirmed.");
        return result.data;
      },
      clearLocal:async()=>{
        const active=await supabase.auth.getSession();
        if(!current())return;
        if(active.error)throw active.error;
        if(!sameClientSession(started,active.data.session))return;
        const {error}=await supabase.auth.signOut({scope:"local"});
        if(error)throw error;
      },
    });
    if(!current())return;
    if(outcome==="others"){
      setSessionInventoryRevision(n=>n+1);
      setMessage("Other sessions signed out. This session remains active.","success");
    }else if(outcome==="local-unconfirmed"){
      setMessage("The server ended the sessions, but this browser could not clear local sign-in.","warning");
    }
  });}
  async function verifyMfa(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget,code=readAuthenticatorCode(new FormData(form));
    if(!factor||code===null)return;
    await submit(async current=>{
      const {error}=await embeddedAuth.mfa.verifyTotp(factor, code);
      if (!current()) return;
      if(error)throw Error(error.message);
      form.reset();setEnrolling(null);await reload();
    });
  }
  async function verifyOwnerStepUp(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const started=session;
    const form=e.currentTarget,code=readAuthenticatorCode(new FormData(form));
    if(!started||code===null)return;
    await submit(async current=>{
      if(!factor)throw Error("Enroll an authenticator before owner access");
      const {error}=await embeddedAuth.mfa.verifyTotp(factor, code);
      if(!current())return;
      if(error)throw Error(error.message);
      form.reset();
      const approved=await api<{ok:boolean}>("/owner/ping","GET",undefined,started);
      if(!current())return;
      if(!approved.ok)throw Error(approved.error);
      if(approved.status!==200 || approved.data?.ok!==true || Object.keys(approved.data).length!==1)
        throw Error("Owner verification was not confirmed.");
      setMessage("Owner MFA verified. Server-side privileged access is active for this session.","success");
    });
  }
  async function addPasskey() {
    const expected = session;
    if (!passkeysAllowed || !expected || profile?.role !== "customer" || profile.id !== expected.user.id) return;
    await submit(async current => {
      const controller = new AbortController();
      pendingPasskeyEnrollment.current = controller;
      try {
        const result = await enrollPasskey(expected, controller.signal, current);
        if (!current() || result === "session-changed") return;
        if (result === "added") { setPasskeyRows(null); setMessage("Passkey added to this account.","success"); }
        else if (result === "unconfirmed") setMessage("Could not confirm whether the passkey was added.");
        else if (result === "unavailable") setMessage("Could not add a passkey. Keep using your existing sign-in methods.");
      } finally {
        if (pendingPasskeyEnrollment.current === controller) pendingPasskeyEnrollment.current = null;
      }
    });
  }
  async function updatePasskeyInventory(removeId?: string) {
    const expected = session;
    if (!passkeysAllowed || !expected || profile?.role !== "customer" || profile.id !== expected.user.id) return;
    if (removeId && (!passkeyRows?.some(row => row.id === removeId) || !window.confirm("Remove this passkey? Keep another sign-in method available."))) return;
    await submit(async current => {
      const inventory = createPasskeyInventory(supabase.auth, expected);
      const result = removeId ? await inventory.remove(removeId, current) : await inventory.read(current);
      if (!current() || result.status === "changed") return;
      if (result.status === "loaded" || result.status === "removed") {
        setPasskeyRows(result.rows);
        if (result.status === "removed") setMessage("Passkey removed from this account.","success");
      } else {
        setPasskeyRows(null);
        setMessage(result.status === "unconfirmed"
          ? "Could not confirm removal. Refresh passkeys before trying again."
          : "Could not manage passkeys. Verify your account and try again.");
      }
    });
  }
  async function setupMfa(){await submit(async current=>{
    if(!mayEnrollBackupTotp(factorIds.length > 0, assurance)){
      throw Error("Verify an existing authenticator before enrolling a backup.");
    }
    const {data,error}=await embeddedAuth.mfa.enrollTotp(factorIds.length > 0 ? "TrillionAI backup authenticator" : "TrillionAI authenticator");
    if (!current()) return;
    if(error)throw Error(error.message);
    if(!data.totp?.qr_code || !data.totp.secret)throw Error("Authenticator setup did not return enrollment details");
    setEnrolling({id:data.id,qr:data.totp.qr_code,secret:data.totp.secret});
  });}
  async function confirmMfa(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget,code=readAuthenticatorCode(new FormData(form));
    if(!enrolling||code===null)return;
    await submit(async current=>{
      const {error}=await embeddedAuth.mfa.verifyTotp(enrolling.id, code);
      if (!current()) return;
      if(error)throw Error(error.message);
      form.reset();setEnrolling(null);await reload();
    });
  }
  async function removeAuthenticator(factorId: string) {
    const started = session;
    if (!started || !window.confirm("Remove this authenticator? This reduces your account protection.")) return;
    await submit(async current => {
      const me = await api("/me","GET",undefined,started);
      if (!current()) return;
      const { data, error } = await supabase.auth.getSession();
      if (!current() || !sameClientSession(started, data.session)) return;
      const access=me.ok?readAccountAccess(me.data,started.user.id):null;
      if (error || access?.kind !== "profile" || access.profile.role !== "customer" || assurance !== "aal2") {
        throw Error("A verified customer session is required to remove an authenticator.");
      }
      await embeddedAuth.mfa.unenrollFactor(factorId);
      if (!current()) return;
      const latest = await supabase.auth.getSession();
      if (!current() || !sameClientSession(started, latest.data.session)) return;
      const refreshed = await supabase.auth.refreshSession();
      if (refreshed.error) {
        if (current()) {
          setProfile(null);
          setAssurance(null);
        }
        throw Error("Authenticator removed. Sign in again to refresh account security.");
      }
      if (current()) await reload();
    });
  }
  async function updatePassword(e:FormEvent){e.preventDefault();await submit(async current=>{
    const validation=validateNewPassword(password,confirm);
    if(validation)throw Error(validation);
    if(!currentPassword)throw Error("Enter your current password");
    const started=session;
    if(!started)return;
    const generation=loginGeneration.current;
    const clearFields=()=>{setCurrentPassword("");setMode("normal");setPassword("");setConfirm("");};
    const proof=await captchaFields(requestCaptcha,"change-password");
    if(!current())return;
    const r=await api("/auth/change-password","POST",{
      current_password:currentPassword,new_password:password,...proof,
    },started);
    if(!current())return;
    if(!r.ok) {
      if (r.error === "too_many_requests") {
        throw Error("Too many password verification attempts. Try again later.");
      }
      if (r.error === "password_proof_unavailable") {
        throw Error("Password verification is temporarily unavailable. Your password wasn't changed.");
      }
      if (r.error === "password_reauthentication_required") {
        throw Error("Sign in again, complete any authenticator check, then change your password.");
      }
      if (r.error === "password_changed_session_revoke_unconfirmed") {
        clearFields();
        setMessage("Your password changed, but signing out prior sessions could not be verified. Sign in with the new password and review active sessions.","warning");
        return;
      }
      if (r.error === "password_update_unconfirmed") {
        throw Error("The password change couldn't be confirmed. Check which password works before trying again.");
      }
      if (r.error === "new_password_not_accepted") {
        throw Error("Choose a different password that meets the account password rules.");
      }
      throw Error(r.error);
    }
    if (!confirmedAccountMutation("password", r.data)) {
      throw Error("Password change status is unknown. Check which password works before trying again.");
    }
    const before=await supabase.auth.getSession().catch(()=>null);
    if (!current() || generation!==loginGeneration.current) return;
    if (before?.data.session && !sameClientSession(started,before.data.session)) return;
    if (before && !before.error && before.data.session) {
      // Some SDK errors still clear local storage. Verify the resulting
      // state, rather than treating the remote error alone as local failure.
      await supabase.auth.signOut({scope:"local"}).catch(()=>null);
    }
    const after=await supabase.auth.getSession().catch(()=>null);
    if (generation!==loginGeneration.current ||
        (after?.data.session && !sameClientSession(started,after.data.session))) return;
    if (!after || after.error || after.data.session) {
      if (!current()) return;
      clearFields();
      setMessage("Prior sessions were signed out, but sign-out in this browser could not be verified. Sign out here, then use the new password.","warning");
      return;
    }
    clearFields();
    setMessage("Password updated. Sign in again with the new password.","success");
  });}
  async function cancelSubscription(s:Subscription){
    await submit(async current=>{
      const expected = session;
      if (!expected || !current()) return;
      const r=await api(`/account/subscriptions/${encodeURIComponent(s.id)}/cancel`,"POST",undefined,expected);
      if (!current()) return;
      if(!r.ok)throw Error(r.error);
      const access = r.status===200?confirmedSubscriptionAccess(r.data):null;
      if (!access) throw Error("Cancellation status is unknown. Review your subscription before trying again.");
      setMessage("Cancellation confirmed. Access until "+(access.accessUntil??"end of current period"),"success");
      await loadSubscriptions();
    });
  }
  async function loadSubscriptions(){
    const expected=session;
    if(!expected)return;
    const ticket=subscriptionsReload.current.begin();
    setSubscriptions(null);
    const r=await api("/account/subscriptions","GET",undefined,expected);
    if(!subscriptionsReload.current.isCurrent(ticket))return;
    const verified=r.ok?readAccountSubscriptions(r.status,r.data):null;
    if(verified)setSubscriptions(verified);
    else setMessage("Subscriptions could not be verified.");
  }
  async function exportData(){await submit(async current=>{
    const expected=session;
    if(!expected || !current())return;
    const r=await api("/account/export","GET",undefined,expected);
    if(!current())return;
    if(!r.ok)throw Error(r.error);
    if(!receivedOwnAccountExport(r.data,expected.user.id)) {
      throw Error("Identity could not verify this export. No file was downloaded.");
    }
    const url=URL.createObjectURL(new Blob([JSON.stringify(r.data,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="trillionai-my-data.json";a.click();
    URL.revokeObjectURL(url);
  });}
  async function deleteAccount(){
    if(!window.confirm("Permanently delete your account? This cannot be undone."))return;
    const typed=window.prompt('Type DELETE to confirm');
    if(typed!=="DELETE")return;
    const pw=window.prompt("Enter your current password to authorize deletion");
    if(!pw)return;
    await submit(async current=>{
      if(!session)return;
      const remove=async (acknowledged=false)=>{
        const proof=await captchaFields(requestCaptcha,"delete-account");
        if(!current())throw Error("Session changed. Please retry.");
        return api<{deleted:boolean}>("/account","DELETE",{
          password:pw,confirm:"DELETE",acknowledge_store_subscriptions:acknowledged,...proof,
        },session);
      };
      let r=await remove();
      if (!current()) return;
      if(!r.ok && r.status===409 && r.error==="store_subscription_needs_cancellation"){
        const detail=r.data as {manageUrls?:string[]}|undefined;
        const urls=(detail?.manageUrls??[]).filter(Boolean).join("\\n");
        const acknowledged=window.confirm("You have an Apple/Google subscription. Deleting this account does NOT stop its billing. Cancel it in the relevant app store.\\n" + urls + "\\n\\nDelete the account anyway?");
        if(!acknowledged)return;
        r=await remove(true);
      }
      if (!current()) return;
      if(!r.ok)throw Error(r.error);
      if (!confirmedAccountMutation("delete", r.data)) {
        throw Error("Account deletion status is unknown. Check your account status before trying again.");
      }
      await supabase.auth.signOut({scope:"local"});
      setProfile(null);setMessage("Account deletion confirmed.","success");
    });
  }
  async function openRecoveryLink() {
    const token = pendingRecoveryToken;
    if (!token) return;
    pendingRecoveryToken = null;
    setOpeningRecovery(true);
    try {
      const { data, error } = await embeddedAuth.verifyEmailLink(token, "recovery");
      if (error || !data.session) throw Error("Recovery link unavailable.");
      setSession(data.session);
      setRecovery(createPasswordRecovery(supabase, data.session));
      setMode("recover");
      setShowRecoveryLink(false);
    } catch {
      setRecoveryLinkError(true);
    } finally {
      setOpeningRecovery(false);
    }
  }

  if(!ready)return <main aria-busy="true">Checking session…</main>;
  if (showRecoveryLink) return <main>
    <h1>Reset your password</h1>
    {recoveryLinkError ? <p role="alert">This link could not be used. Request a new password reset link.</p> :
      <button type="button" disabled={openingRecovery} onClick={openRecoveryLink}>
        {openingRecovery ? "Checking link…" : "Continue password reset"}
      </button>}
    <p><a href="/">Back to sign in</a></p>
  </main>;
  const verificationLanding = window.location.pathname === "/verified";
  if (verificationLanding && !session) return <main>
    <h1>Verify your email</h1>
    <p>Open the confirmation email in the browser where you signed up. If you already confirmed your email, sign in. If your link expired, choose Resend verification on the sign-in page.</p>
    <a href="/">Back to sign in</a>
  </main>;
  return <main>
    <h1>TrillionAI Identity</h1>
    <p className="muted">Secure account registration, verification and management</p>
    <IdentityStatus message={notice.text} className={notice.tone==="success"?"good":notice.tone==="warning"?"muted":"error"}/>
    {mode==="recover" && session && recovery ? <IdentityPasswordRecovery recovery={recovery} onComplete={()=>{setMode("normal");setMessage("Password updated. Sign in again with your new password.","success");}}/>:
    !session?<IdentityAuth supabase={supabase}
      verificationUrl={verificationUrl}
      recoveryUrl={recoveryUrl}
      requestCaptcha={requestCaptcha}
      requestEmailRegistrationCode={input=>publicPost("/auth/passwordless/register", input)}
      onPasswordSignIn={signedIn=>{
        const id=clientSessionId(signedIn.access_token);
        if(id)setFocusAfterPasswordSignIn(signedIn.user.id+":"+id);
      }}
      passkeyOrigin={import.meta.env.VITE_IDENTITY_PASSKEY_ORIGIN}
      browserSessionPreference={<BrowserSignInPreference/>}
      signupWaitlist={import.meta.env.VITE_IDENTITY_SIGNUP_WAITLIST === "true" ? <SignupWaitlist/> : undefined}
      passwordless={<><PasswordlessSignIn requestCaptcha={requestCaptcha}/><EmailLinkSignIn requestCaptcha={requestCaptcha}/></>}/>:
    mfaPending?<section><h2 ref={mfaHeading} tabIndex={-1}>Two-step verification required</h2>
      {factorIds.length>1&&<label>Choose authenticator
        <select value={factor ?? ""} onChange={e=>setFactor(e.target.value)}>
          {factorIds.map((id,index)=><option key={id} value={id}>Authenticator {index+1}</option>)}
        </select>
      </label>}
      <form key={JSON.stringify(["sign-in",session.user.id,connectedAccountKey,factor])} onSubmit={verifyMfa}>
      <AuthenticatorCodeInput label="Six-digit authenticator code" busy={busy}/>
      <button disabled={busy}>Verify</button></form>
      <p className="muted">Use a backup authenticator if your primary device is unavailable. Password recovery does not disable MFA.</p>
      <button disabled={busy} className="secondary" onClick={()=>void submit(async current=>{
        if (!session || !current()) return;
        const result=await api("/account/mfa/recovery-request","POST",{},session);
        if (!current()) return;
        if(!result.ok)throw Error(result.error);
        if (!confirmedAccountMutation("recovery", result.data)) {
          throw Error("Lost-factor request status is unknown. Your account remains protected.");
        }
        setMessage("Lost-factor request recorded. Your account remains protected. No MFA reset has been approved.","success");
      })}>I lost access to every authenticator</button>
      <p className="muted">This records a security review request only. It cannot unlock the account or reset an owner's MFA.</p>
      <button className="secondary" onClick={()=>void signOut()}>Sign out</button></section>:
    !profile?<section><p role="status">Checking verified account access.</p><button onClick={()=>void reload()}>Retry</button><button className="secondary" onClick={()=>void signOut()}>Sign out</button></section>:
    window.location.pathname==="/oauth/consent" ?
    <OAuthConsent key={session.user.id + ":" + clientSessionId(session.access_token)} session={session}/> :
    <>{verificationLanding && profile.id === session.user.id && session.user.email_confirmed_at &&
      <section aria-labelledby="welcome-heading">
        <h2 id="welcome-heading">Welcome to TrillionAI Identity</h2>
        <p>Your account email is verified. Set up an authenticator and review your active sessions to help protect your account.</p>
        <ul>
          <li><a href="#account-security">Review account security</a></li>
          <li><a href="#session-management">Review active sessions</a></li>
        </ul>
      </section>}
      <p>Signed in as {session.user.email}</p><button className="secondary" onClick={()=>void signOut()}>Sign out</button>
      <section id="session-management"><h2>Session management</h2>
        {connectedAccountKey && <SessionInventory key={session.user.id+":"+connectedAccountKey+":"+sessionInventoryRevision} session={session}/>}
        {connectedAccountKey && <RecordedPasswordSignIns key={session.user.id+":"+connectedAccountKey} session={session}/>}
        <button disabled={busy} onClick={()=>{if(window.confirm("Sign out all other devices?"))void signOut("others");}}>Sign out other devices</button>
        <button disabled={busy} onClick={()=>{if(window.confirm("Sign out every device, including this one?"))void signOut("global");}}>Sign out all devices</button>
        <p className="muted">Revoked sessions are rejected by the Identity API. Other services may accept existing tokens until expiry.</p>
      </section>
      {connectedAccountKey && import.meta.env.VITE_IDENTITY_DOMAIN_JOIN_INTAKE === "true" &&
        <DomainJoinIntake key={"domain-intake:"+session.user.id+":"+connectedAccountKey}
          submit={() => api("/v1/domain-join-requests","POST",{},session)}/>}
      <TeamAdministration key={"team:"+session.user.id+":"+connectedAccountKey} session={session}
        renderDomainReview={connectedAccountKey && import.meta.env.VITE_IDENTITY_DOMAIN_JOIN_REVIEW === "true"
          ? org => <DomainJoinReview key={org} load={after => api(domainJoinPagePath(org,after),"GET",undefined,session)}/>
          : undefined}/>
      {connectedAccountKey && <DeveloperApplications key={"clients:"+session.user.id+":"+connectedAccountKey} session={session}/>}
      {connectedAccountKey && <OrganisationInvitations key={session.user.id+":"+connectedAccountKey} session={session}/>}
      <section id="account-security"><h2>Account security</h2><p>Role: {profile?.role ?? "customer"}</p>
        {passkeysAllowed && profile.role === "customer" && <>
          <button type="button" disabled={busy} onClick={() => void addPasskey()}>Add a passkey</button>
          <button type="button" disabled={busy} onClick={() => void updatePasskeyInventory()}>View passkeys</button>
          {passkeyRows?.length === 0 && <p role="status">No passkeys on this account.</p>}
          {passkeyRows && passkeyRows.length > 0 && <ul aria-label="Passkeys on this account">
            {passkeyRows.map((row,index) => <li key={row.id}>
              {row.name || `Passkey ${index+1}`}
              {row.createdAt && <span> · Added {new Date(row.createdAt).toLocaleDateString()}</span>}
              <button type="button" disabled={busy} onClick={() => void updatePasskeyInventory(row.id)}>Remove passkey {index+1}</button>
            </li>)}
          </ul>}
        </>}
        {!enrolling && mayEnrollBackupTotp(factorIds.length>0,assurance) &&
          <button disabled={busy} onClick={setupMfa}>{factorIds.length>0?"Enroll backup authenticator":"Enable authenticator MFA"}</button>}
        {enrolling && <form key={JSON.stringify(["enrollment",session.user.id,connectedAccountKey,enrolling.id])} onSubmit={confirmMfa}><p>Scan this QR code in your authenticator app or enter the key:</p>
          <img className="qr" src={enrolling.qr} alt="MFA enrollment QR"/><p><code>{enrolling.secret}</code></p>
          <AuthenticatorCodeInput label="Six-digit code" busy={busy}/><button disabled={busy}>Confirm MFA</button></form>}
        {factor&&<><p className="good">{factorIds.length} verified authenticator{factorIds.length===1?"":"s"} enrolled</p>
          {factorIds.length===1&&<p className="muted">Enroll a backup authenticator on a separate device before losing access to this one. Identity does not offer recovery codes.</p>}
          {factorIds.length>1&&<p className="muted">You can choose either verified authenticator at sign-in. Keep the devices separate and secure.</p>}
          {profile?.role === "customer" && assurance === "aal2" && factorIds.map((id, index) =>
            <button key={id} disabled={busy} onClick={() => void removeAuthenticator(id)}>
              Remove authenticator {index + 1}
            </button>
          )}
        </>}
        <p className="muted">Only the server can assign owner permissions.</p></section>
      {(profile?.role==="owner"||profile?.role==="admin")&&<RecoveryReview key={"mfa-review:"+session.user.id+":"+connectedAccountKey} isOwner={profile.role==="owner"} session={session}/>}
      {profile?.role==="owner"&&<section><h2>Private owner verification</h2>
        <p>The server requires a fresh authenticator challenge for privileged operations.</p>
        <form key={JSON.stringify(["owner",session.user.id,connectedAccountKey,factor])} onSubmit={verifyOwnerStepUp}>
          <AuthenticatorCodeInput label="Fresh six-digit code" busy={busy}/>
          <button disabled={busy}>Verify private owner access</button>
        </form>
      </section>}
      {connectedAccountKey && profile.role === "customer" && import.meta.env.VITE_IDENTITY_CUSTOMER_SUPPORT_VIEW === "true" &&
        <CustomerSupportConsent key={"support-consent:"+session.user.id+":"+connectedAccountKey}
          open={()=>api("/account/support-view","POST",{confirmation:"ALLOW_READ_ONLY_SUPPORT"},session)}
          revoke={()=>api("/account/support-view","DELETE",undefined,session)}/>}
      {showOwnerCustomerLookup(import.meta.env.VITE_IDENTITY_CUSTOMER_SUPPORT_VIEW,
        profile?.role, assurance, profile?.id, session.user.id, connectedAccountKey) &&
        <OwnerSupportView key={"support-review:"+session.user.id+":"+connectedAccountKey}
          load={grant_id=>api("/owner/support-view/read","POST",{grant_id},session)}/>}
      {showOwnerCustomerLookup(import.meta.env.VITE_IDENTITY_OWNER_CUSTOMER_LOOKUP,
        profile?.role, assurance, profile?.id, session.user.id, connectedAccountKey) &&
        <OwnerCustomerLookup key={"lookup:" + session.user.id + ":" + connectedAccountKey} ownerId={session.user.id}
          lookup={selector => api("/owner/customers/lookup", "POST", selector, session)}/>}
      {showOwnerCustomerLookup(import.meta.env.VITE_IDENTITY_OWNER_CUSTOMER_SUSPENSION,
        profile?.role, assurance, profile?.id, session.user.id, connectedAccountKey) &&
        <OwnerCustomerSuspension key={"suspension:"+session.user.id+":"+connectedAccountKey} ownerId={session.user.id}
          request={(path,action)=>api(path,action?"POST":"GET",action,session)}/>}
      {showOwnerCustomerLookup(import.meta.env.VITE_IDENTITY_OWNER_SIGNUP_WAITLIST_REVIEW,
        profile?.role, assurance, profile?.id, session.user.id, connectedAccountKey) &&
        <OwnerWaitlistReview key={"waitlist:" + session.user.id + ":" + connectedAccountKey}
          load={after => api(ownerWaitlistPagePath(after), "GET", undefined, session)}
          decide={import.meta.env.VITE_IDENTITY_OWNER_SIGNUP_WAITLIST_DECISION === "true"
            ? (path, body) => api(path, "POST", body, session) : undefined}/>}
      {connectedAccountKey && <ConnectedAccounts key={session.user.id + ":" + connectedAccountKey} load={loadConnectedAccounts}/>}
      <ProfileEditor key={session.user.id + ":" + clientSessionId(session.access_token)} session={session}/>
      <CommunicationPreferences key={"comms:" + session.user.id + ":" + clientSessionId(session.access_token)} session={session}/>
      <section><h2>Change email</h2><p>New email must be verified.</p>
        <button disabled={busy} onClick={()=>void submit(async(current)=>{
          const next=window.prompt("New email");if(!next||!current())return;
          await embeddedAuth.requestEmailChange(next,session);
          if(current())setMessage("Email change requested. Follow the provider’s verification instructions to complete it.","success");
        })}>Change email</button></section>
      <section><h2>Change password</h2><form onSubmit={updatePassword}>
        <PasswordField label="Current password" autoComplete="current-password" required maxLength={128} value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)}/>
        <PasswordField showStrength label="New password (12+ characters)" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={event=>setPassword(event.target.value)}/>
        <PasswordField label="Confirm password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirm} onChange={event=>setConfirm(event.target.value)}/>
        <button disabled={busy}>Update password</button></form></section>
      <section><h2>Subscription management</h2><BillingCheckout key={"billing:"+session.user.id+":"+connectedAccountKey} session={session}/><button disabled={busy} onClick={()=>void loadSubscriptions()}>View subscriptions</button>
        {subscriptions?.length===0&&<p>No subscriptions reported.</p>}
        {subscriptions?.map(s=><div key={s.id} className="box"><b>{s.plan}</b> — {s.amountLabel}<p>{s.status==="cancelled"?"Cancelled":"Renews "+(s.renewsAt??"unknown")}</p>
          {s.status!=="cancelled"&&(s.store==="direct"?<button disabled={busy} onClick={()=>void cancelSubscription(s)}>Cancel subscription</button>:<p>Manage through {s.store}: {s.manageUrl&&<a href={s.manageUrl}>Subscription settings</a>}</p>)}</div>)}</section>
      <section><h2>Your data</h2>
        <p>This export contains Identity account records and any configured additions. It does not certify a complete export from every product.</p>
        <button onClick={exportData}>Export Identity data</button></section>
      <section><h2>Delete account</h2><DeletionReadiness key={"deletion:"+session.user.id+":"+connectedAccountKey} session={session}/><p>Permanent deletion must first verify that connected subscriptions are cancelled and product data is removed.</p>
        <p>If you signed up with an email code and have never set a password, sign out and use “Forgot your password?” first.</p>
        <button className="danger" disabled={busy} onClick={()=>void deleteAccount()}>Delete my account</button></section>
    </>}
  </main>;
}
