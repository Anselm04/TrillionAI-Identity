import { useState, type FormEvent } from "react";
import { api } from "./api";

import type { ClientSessionSnapshot } from "./session-continuity";
import { confirmedRecoveryAction, readRecoveryAssessment, readRecoveryPage, readRecoveryPreview,
  type RecoveryCase, type AssessmentStatus } from "./recovery-review-receipt";

type Outcome = "identity_evidence_sighted" | "insufficient_evidence";
type EvidenceMethod = "in_person" | "verified_callback" | "verified_external_record";

function ReviewAttestation({caseId,session}:{caseId:string;session:ClientSessionSnapshot}) {
  const [outcome,setOutcome]=useState<Outcome>("insufficient_evidence");
  const [method,setMethod]=useState<EvidenceMethod>("in_person");
  const [digest,setDigest]=useState("");
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const [recorded,setRecorded]=useState(false);
  async function submit(event:FormEvent) {
    event.preventDefault();
    if (busy || recorded) return;
    if(!/^[a-f0-9]{64}$/.test(digest)){setStatus("Provide a 64-character lowercase SHA-256 reference fingerprint.");return;}
    setBusy(true);setStatus("");
    try {
      const result=await api<{recorded:boolean;authorizationGranted:boolean;mfaChanged:boolean}>(
        "/admin/mfa-recovery/requests/"+encodeURIComponent(caseId)+"/reviews","POST",
        {outcome,method,evidence_reference_sha256:digest},session);
      if(!result.ok){setStatus(result.error);return;}
      if(!confirmedRecoveryAction("review",result.status,result.data)){
        setStatus("Unexpected server review response. No reset requested.");return;
      }
      setDigest("");setRecorded(true);
      setStatus("Review attestation recorded. No account access or MFA permissions were changed.");
    } finally {setBusy(false);}
  }
  return <form onSubmit={e=>void submit(e)}>
    <p className="muted">Record only your own independently completed review. Never enter identity documents, passwords, OTP codes, or recovery tokens.</p>
    <label>Review outcome
      <select value={outcome} onChange={e=>setOutcome(e.target.value as Outcome)}>
        <option value="insufficient_evidence">Insufficient independent evidence</option>
        <option value="identity_evidence_sighted">Independent evidence sighted</option>
      </select>
    </label>
    <label>Verification category
      <select value={method} onChange={e=>setMethod(e.target.value as EvidenceMethod)}>
        <option value="in_person">In-person review</option>
        <option value="verified_callback">Verified callback</option>
        <option value="verified_external_record">Verified external record</option>
      </select>
    </label>
    <label>SHA-256 fingerprint of an independently retained evidence reference
      <input value={digest} onChange={e=>setDigest(e.target.value)} maxLength={64}
        pattern="[a-f0-9]{64}" autoComplete="off" required/>
    </label>
    <button disabled={busy||recorded}>Record review attestation (no unlock)</button>
    {status&&<p role="status">{status}</p>}
  </form>;
}

const explanations: Record<AssessmentStatus,string> = {
  awaiting_independent_reviews:"Fewer than two eligible independent reviews are recorded.",
  evidence_disputed:"At least one reviewer reported insufficient evidence. Further independent investigation is required.",
  owner_reviewer_required:"Two reviewers exist, but none is a current owner.",
  independent_review_recorded:"Independent review records satisfy the evidence-assessment threshold. This is NOT recovery authorization.",
  owner_recovery_requires_external_governance:"An owner cannot review their own case. Owner recovery requires a separate external governance process.",
};
function RecoveryAssessment({caseId,isOwner,session}:{caseId:string;isOwner:boolean;session:ClientSessionSnapshot}) {
  const [result,setResult]=useState<ReturnType<typeof readRecoveryAssessment>>(null);
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  async function check(){
    if(busy)return;
    setBusy(true);setStatus("");setResult(null);
    try {
      const response=await api("/admin/mfa-recovery/requests/"+encodeURIComponent(caseId)+"/assessment","GET",undefined,session);
      if(!response.ok){setStatus(response.error);return;}
      const assessment=readRecoveryAssessment(response.status,response.data);
      if(!assessment){
        setStatus("Unexpected authorization response; do not proceed.");return;
      }
      setResult(assessment);
    } finally {setBusy(false);}
  }
  async function approve(){
    if(busy||!isOwner||result?.status!=="independent_review_recorded")return;
    if(!window.confirm("Record approval for this recovery case? Account access and factors will not change."))return;
    setBusy(true);setStatus("");
    try {
      const response=await api<{decision:string;mfaChanged:boolean;unlockAuthorized:boolean}>(
        "/owner/mfa-recovery/requests/"+encodeURIComponent(caseId)+"/approve","POST",{confirm:"APPROVE"},session);
      if(!response.ok){setStatus(response.error);return;}
      if(!confirmedRecoveryAction("approve",response.status,response.data)){
        setStatus("Unexpected recovery response. Inspect the recorded decision.");return;
      }
      setResult(null);setStatus("Recovery approval recorded. Account access and MFA have not changed.");
    }finally {setBusy(false);}
  }
  async function previewReset() {
    if (busy || !isOwner) return;
    setBusy(true);
    setStatus("");
    try {
      const response = await api<{
        totpCount: number;
        otherFactorCount: number;
        mfaChanged: false;
        unlockAuthorized: false;
      }>("/owner/mfa-recovery/requests/" + encodeURIComponent(caseId) + "/reset-preview","GET",undefined,session);
      if (!response.ok) {
        setStatus(response.error === "recovery_reset_preview_ineligible"
          ? "An active approval from this session is required."
          : "Unable to load the factor inventory.");
        return;
      }
      const preview = readRecoveryPreview(response.status,response.data);
      if (!preview) {
        setStatus("Unexpected factor inventory response.");
        return;
      }
      setStatus(`Current inventory: ${preview.totpCount} TOTP factor(s), ${preview.otherFactorCount} other factor(s).`);
    } finally {
      setBusy(false);
    }
  }
  async function resetTotp() {
    if (busy || !isOwner) return;
    if (!window.confirm("Remove all TOTP authenticators and revoke all current sessions for this account?")) return;
    setBusy(true);
    setStatus("");
    try {
      const response = await api<{ resetRecorded: boolean; sessionsRevokedAtReset: boolean }>(
        "/owner/mfa-recovery/requests/" + encodeURIComponent(caseId) + "/reset",
        "POST", { confirm: "RESET_TOTP" },session,
      );
      if (!response.ok) {
        setStatus(response.error === "recovery_reset_ineligible"
          ? "This case is not eligible for TOTP reset."
          : "Reset outcome could not be confirmed. Refresh the case before retrying.");
        return;
      }
      if (!confirmedRecoveryAction("reset",response.status,response.data)) {
        setStatus("Unexpected reset response. Refresh the case before retrying.");
        return;
      }
      setResult(null);
      setStatus("TOTP reset recorded and existing sessions revoked. The claimant can enroll a new authenticator.");
    } finally {
      setBusy(false);
    }
  }
  async function reject(){
    if(busy||!isOwner||result?.status!=="evidence_disputed")return;
    if(!window.confirm("Reject and close this disputed recovery request? Account access and MFA will not change."))return;
    setBusy(true);setStatus("");
    try {
      const response=await api<{closed:boolean;decision:string;authorizationGranted:boolean;mfaChanged:boolean}>(
        "/owner/mfa-recovery/requests/"+encodeURIComponent(caseId)+"/reject","POST",{confirm:"REJECT"},session);
      if(!response.ok){setStatus(response.error);return;}
      if(!confirmedRecoveryAction("reject",response.status,response.data)){
        setStatus("Unexpected closure response. Inspect the case status before retrying.");return;
      }
      setResult(null);setStatus("Case rejected and closed. No MFA or account access changes were made.");
    }finally {setBusy(false);}
  }
  return <div>
    <button className="secondary" disabled={busy} onClick={()=>void check()}>Check independent review status</button>
    {result&&<p role="status">{explanations[result.status]} Verified reviewer count: {result.independentReviewCount}. No account access or MFA reset is authorized.</p>}
    {isOwner&&result?.status==="independent_review_recorded"&&
      <button disabled={busy} onClick={()=>void approve()}>Record recovery approval</button>}
    {isOwner&&result?.status==="evidence_disputed"&&
      <button className="danger" disabled={busy} onClick={()=>void reject()}>Reject disputed case (no MFA changes)</button>}
    {isOwner && <button disabled={busy} onClick={() => void previewReset()}>Preview factor inventory</button>}
    {isOwner && <button className="danger" disabled={busy} onClick={() => void resetTotp()}>Reset approved TOTP</button>}

    {status&&<p role="status">{status}</p>}
  </div>;
}

/** Reviewer queue is restricted by the API to privileged fresh-MFA sessions. */

export function RecoveryReview({isOwner,session}:{isOwner:boolean;session:ClientSessionSnapshot}) {
  const [cases,setCases]=useState<RecoveryCase[]>([]);
  const [cursor,setCursor]=useState<string|null>(null);
  const [nextCursor,setNextCursor]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  async function load(after:string|null=null) {
    if (busy) return;
    setBusy(true);setError("");setLoaded(false);setCases([]);setNextCursor(null);setCursor(null);
    try {
      const url="/admin/mfa-recovery/requests?limit=25"+(after?"&after="+encodeURIComponent(after):"");
      const result=await api(url,"GET",undefined,session);
      if(!result.ok){setError(result.error);return;}
      const page=readRecoveryPage(result.status,result.data,after);
      if(!page){setError("Recovery case list could not be verified.");return;}
      setCases(page.cases);setCursor(after);setNextCursor(page.nextCursor);setLoaded(true);
    } finally {setBusy(false);}
  }
  return <section>
    <h2>Security: MFA recovery review</h2>
    <p className="muted">Reviewers can record an independently completed evidence attestation. This is not an account unlock or an MFA reset. An owner can execute a TOTP reset after the case has an active approval.</p>
    <button disabled={busy} onClick={()=>void load()}>{loaded?"Refresh pending cases":"View pending cases"}</button>
    {error&&<p role="alert">{error}</p>}
    {loaded&&cases.length===0&&<p>No pending cases in this page.</p>}
    {cases.map(item=><div className="box" key={item.case_id}>
      <p><strong>Account:</strong> <code>{item.user_id}</code></p>
      <p><strong>Recovery case:</strong> <code>{item.case_id}</code> (version {item.case_version})</p>
      <p>Role recorded at request: {item.requested_role}</p>
      <p>Requested: {new Date(item.created_at).toLocaleString()}</p>
      <ReviewAttestation caseId={item.case_id} session={session}/>
      <RecoveryAssessment caseId={item.case_id} isOwner={isOwner} session={session}/>
    </div>)}
    {loaded&&cursor!==null&&<button className="secondary" disabled={busy} onClick={()=>void load()}>First page</button>}
    {loaded&&nextCursor&&<button className="secondary" disabled={busy} onClick={()=>void load(nextCursor)}>Next page</button>}
  </section>;
}
