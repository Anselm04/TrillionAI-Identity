import { checkedSessionInventory } from "./checked-session-inventory.js";
import { checkFreshAuthenticator } from "./authz.js";
import { createPasswordDenialSignal } from "./password-denial-signal.js";
import { verifiedContact } from "./verified-contact.js";
import { authHealthReceipt, createReadinessCheck } from "./readiness.js";
import { createReadinessTransitions } from "./readiness-events.js";
import { boundedAuthProviderFetch, refreshProviderDeadline } from "./auth-provider-fetch.js";
import { createRefreshSingleFlight } from "./refresh-single-flight.js";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { passwordlessRegistrationClaimsRejected, passwordlessRegistrationOptions, passwordlessRegistrationReplyIsNeutral, passwordlessRequestOptions, passwordRecoveryRequestIsNeutral, registrationReplyIsNeutral, verificationResendIsNeutral } from "./passwordless.js";
import { deliverEmailSignInLink } from "./email-link-delivery.js";
import { requireAudit, AuditUnavailableError } from "./required-audit.js";
import { credentialIssueInput, issueServiceKey, digestServiceKey } from "./service-credentials.js";
import { developerClientInput } from "./developer-client.js";
import { createCheckoutProvider, parseCheckoutPlans } from "./stripe-checkout.js";
import { initializeAccountLifecycle } from "./account-lifecycle.js";
import { createAccountExportReader } from "./account-export-reader.js";
import { tenantMemberPage, tenantInvitationPage } from "./tenant-page-projection.js";
import { verifyStripeEvent, subscriptionEvent } from "./stripe-webhook.js";
import { issueInvitation, invitationDigest } from "./invitations.js";
import { collectPages } from "./pagination.js";
import express, { type Request, type Response, type NextFunction } from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { createSharedRateCheck, rateKey, enforceCombinedRate, accountRateKey, accountRateOutcome, type AccountRateScope, verifiedServiceQuota } from "./shared-rate.js";
import { z } from "zod";
import { config } from "./config.js";
import { admin, publicAuthClient } from "./supabase.js";
import { guard, type AuthRequest } from "./guards.js";
import { authenticatedPermanentIdentity } from "./session-id.js";
import { refreshCredentialSchema, refreshedSessionBinding } from "./refresh-session-guard.js";
import { hooks } from "./hooks.js";
import { initializeStripeBilling } from "./stripe-bootstrap.js";
import { cancelDirectSubscriptionVerified, BillingVerificationError } from "./billing.js";
import { directBillingIsCancelled, storeSubscriptionsRequireAcknowledgement } from "./deletion.js";
import { canRequestLostMfaRecovery } from "./mfa-recovery.js";
import { recoveryQueueQuery, readRecoveryQueueRows } from "./mfa-recovery-queue.js";
import { recoveryReviewInput, mayAttestRecoveryReview } from "./mfa-recovery-review.js";
import { assessmentCaseId, assessRecoveryEvidence } from "./mfa-recovery-assessment.js";
import { mayRejectRecovery, recoveryRejectionInput, recoveryRejectionCaseId } from "./mfa-recovery-rejection.js";
import { loadRecoveryFactorPreview } from "./mfa-recovery-reset-preview.js";
import { registerRecoveryCodeRoutes } from "./recovery-code-routes.js";
import { registerTrustedDeviceRoutes } from "./trusted-device-routes.js";
import { registerRecoveryContactRoutes } from "./recovery-contact-routes.js";

class BrowserOriginDenied extends Error {}

export const app = express();
app.disable("x-powered-by");
if(config.TRUST_PROXY_HOPS>0)app.set("trust proxy",config.TRUST_PROXY_HOPS);
app.use(helmet());
app.use((_, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
const allowedOrigins = new Set([new URL(config.APP_URL).origin, ...config.ALLOWED_ORIGINS]);
app.use(cors({ origin: (origin, callback) => {
  if (!origin || allowedOrigins.has(origin)) callback(null, true);
  else callback(new BrowserOriginDenied());
}, credentials: false }));
app.post("/webhooks/stripe",express.raw({type:"application/json",limit:"256kb"}),wrap(async(req,res)=>{
 const secret=process.env.STRIPE_WEBHOOK_SECRET?.trim();
 if(!secret){res.status(503).json({error:"webhook_not_configured"});return;}
 let event;
 try {
  if(!Buffer.isBuffer(req.body))throw Error("invalid_body");
  event=verifyStripeEvent(req.body,req.header("stripe-signature")??"",secret);
 } catch {res.status(400).json({error:"invalid_webhook"});return;}
 const mode=process.env.STRIPE_EVENT_MODE;
 if(!["test","live"].includes(mode??"") || event.livemode!==(mode==="live")){res.status(400).json({error:"webhook_mode_mismatch"});return;}
 let record;
 try {record=subscriptionEvent(event);} catch {res.status(400).json({error:"invalid_event"});return;}
 if(!record){res.json({received:true});return;}
 const {error}=await admin.from("identity_stripe_events").insert({
  event_id:record.eventId,customer_id:record.customerId,subscription_id:record.subscriptionId,
  event_created:record.eventCreated,status:record.status,live_mode:record.liveMode
 });
 if(error&&error.code!=="23505"){res.status(503).json({error:"webhook_storage_unavailable"});return;}
 res.json({received:true});
}));
app.use(express.json({ limit: "16kb" }));
const localLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false });
const sharedRateCheck=createSharedRateCheck((key,signal)=>enforceCombinedRate(key,signal,
 async(key,signal)=>{
  const {data,error}=await admin.rpc("identity_rate_hit",{p_key:key}).abortSignal(signal);
  return error?null:data;
 },
 async(key,signal)=>{
  const {data,error}=await admin.rpc("identity_rate_rolling_hit",{p_key:key}).abortSignal(signal);
  return error?null:data;
 }));
const observePasswordDenial = createPasswordDenialSignal(
  createSharedRateCheck(async (key, signal) => {
    const {data,error}=await admin.rpc("identity_rate_rolling_hit",{p_key:key}).abortSignal(signal);
    return error?null:data;
  }, 8, 1000),
  name => { console.warn(JSON.stringify({event:name})); },
);
function distributedLimiter(req:Request,res:Response,next:NextFunction){
 if(config.IDENTITY_RATE_MODE!=="shared"){next();return;}
 void (async()=>{
  let decision;
  try{decision=await sharedRateCheck(rateKey(config.IDENTITY_RATE_SECRET??"",ipKeyGenerator(req.ip??"")));}
  catch{decision=null;}
  if(!decision){res.status(503).json({error:"rate_limit_unavailable"});return;}
  if(!decision.allowed){res.setHeader("Retry-After",String(Math.max(1,Math.min(900,decision.reset_epoch-Math.floor(Date.now()/1000)))));res.status(429).json({error:"too_many_requests"});return;}
  next();
 })().catch(next);
}
const limiter=[localLimiter,distributedLimiter];
registerRecoveryCodeRoutes(app,limiter);
registerTrustedDeviceRoutes(app,limiter);
registerRecoveryContactRoutes(app,limiter);
const email = z.string().trim().email().max(254).transform(v => v.toLowerCase());
const username = z.string().trim().regex(/^[A-Za-z][A-Za-z0-9_]{2,31}$/).transform(value => value.toLowerCase());
const usernameMapping = z.strictObject({ user_id: z.uuid(), email });
const captchaToken = z.string().min(1).max(8192).refine(value => !/\s/.test(value)).optional();
// Supabase Auth bcrypt accepts no more than 72 UTF-8 bytes for a new password.
const newPassword = z.string().min(12).refine(value => Buffer.byteLength(value,"utf8") <= 72);
function wrap(fn: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res)).catch(next); };
}
const principal = (req: Request) => (req as AuthRequest).principal!;
const neutral = { message: "If this address is eligible, an email has been requested." };
async function permitAccountAttempt(req:Request,res:Response,scope:AccountRateScope,address:string,acknowledgement=neutral):Promise<boolean>{
 if(config.IDENTITY_RATE_MODE!=="shared")return true;
 let decision=null;
 try{decision=await sharedRateCheck(accountRateKey(config.IDENTITY_RATE_SECRET??"",scope,address,scope==="login"?ipKeyGenerator(req.ip??""):undefined));}catch{/* fail closed */}
 const outcome=accountRateOutcome(scope,decision);
 if(outcome==="allow")return true;
 if(outcome==="neutral"){res.status(202).json(acknowledgement);return false;}
 if(outcome==="unavailable"){res.status(503).json({error:"rate_limit_unavailable"});return false;}
 res.setHeader("Retry-After",String(Math.max(1,Math.min(900,decision!.reset_epoch-Math.floor(Date.now()/1000)))));
 res.status(429).json({error:"too_many_requests"});return false;
}

async function audit(action: string, uid?: string) {
  await requireAudit(async () => {
    // A timed-out write may have committed. Preserve the unconfirmed outcome
    // and do not retry here: a retry could duplicate the record.
    const { error } = await admin.from("identity_audit_log")
      .insert({ user_id: uid ?? null, action })
      .abortSignal(AbortSignal.timeout(4_000));
    return { error };
  });
}

app.get("/health", (_req, res) => res.json({ status: "ok" }));
// Both provider paths are needed for authentication. Neither response is
// exposed by this endpoint; the Auth listener uses only the publishable key.
const authHealthURL=config.SUPABASE_URL+"/auth/v1/health";
const observeReadiness=config.IDENTITY_READINESS_EVENTS
  ? createReadinessTransitions(event=>console.warn(JSON.stringify({event}))) : undefined;
const checkReadiness=createReadinessCheck(async signal=>{
 const authProbe=async()=>{
  const response=await fetch(authHealthURL,{
   headers:{apikey:config.SUPABASE_PUBLISHABLE_KEY},signal,redirect:"error",cache:"no-store",
  });
  return authHealthReceipt(response);
 };
 // Do not release the single-flight slot while a sibling probe still runs.
 const [auth,roles]=await Promise.allSettled([
  authProbe(),
  admin.from("identity_global_roles").select("user_id").limit(1).abortSignal(signal),
 ]);
 return auth.status==="fulfilled"&&auth.value&&roles.status==="fulfilled"&&
  !roles.value.error&&Array.isArray(roles.value.data);
},2000,observeReadiness);
app.get("/ready",wrap(async(_req,res)=>{
 const ready=await checkReadiness();
 res.status(ready?200:503).json({status:ready?"ready":"not_ready"});
}));
app.post("/auth/register", limiter, wrap(async (req, res) => {
  const v = z.object({ email, password: newPassword, captchaToken }).safeParse(req.body);
  if (!v.success) { res.status(400).json({ error: "Use a valid email and a password of at least 12 characters and at most 72 UTF-8 bytes." }); return; }
  if(!await permitAccountAttempt(req,res,"email-delivery",v.data.email))return;
  const { email: address, password, captchaToken: proof } = v.data;
  const { error } = await publicAuthClient(boundedAuthProviderFetch()).auth.signUp({ email: address, password,
    options: { emailRedirectTo: new URL("/verified", config.APP_URL).href, captchaToken: proof } });
  // The pinned provider rejects weak signup passwords before any account lookup.
  // Report only the password policy outcome, not provider diagnostics or account state.
  if (error?.status === 422 && error.code === "weak_password") {
    res.status(422).json({ error: "new_password_not_accepted" }); return;
  }
  if (error && !registrationReplyIsNeutral(error.code)) {
    res.status(error.status === 429 ? 429 : 503).json({
      error: error.status === 429 ? "too_many_requests" : "registration_unavailable",
    }); return;
  }
  res.status(202).json(neutral);
}));
// This queue only records a request for invitation review. It does not call
// Auth, send mail, confirm an account, or write an admission.
if (config.IDENTITY_SIGNUP_WAITLIST) {
  app.post("/auth/waitlist", limiter, wrap(async (req, res) => {
    const input = z.strictObject({
      email: email.refine(value => /^[!-~]+$/.test(value)),
      request_invite_contact: z.literal(true),
    }).safeParse(req.body);
    if (!input.success) { res.status(400).json({error:"invalid_waitlist_request"}); return; }
    const acknowledgement = {message:"If eligible, your waitlist request may be reviewed."};
    if (!await permitAccountAttempt(req,res,"signup-waitlist",input.data.email,acknowledgement)) return;
    const result = await admin.rpc("identity_request_signup_waitlist", {p_email:input.data.email})
      .abortSignal(AbortSignal.timeout(4000)).then(value=>value,()=>null);
    if (!result || result.error) { res.status(503).json({error:"waitlist_unavailable"}); return; }
    res.status(202).json(acknowledgement);
  }));
}
app.post("/auth/resend", limiter, wrap(async (req, res) => {
  const v = z.object({ email, captchaToken }).safeParse(req.body);
  if (!v.success) { res.status(400).json({ error: "Valid email required" }); return; }
  if(!await permitAccountAttempt(req,res,"email-delivery",v.data.email))return;
  const { error } = await publicAuthClient(boundedAuthProviderFetch()).auth.resend({ email: v.data.email, type: "signup",
    options: { emailRedirectTo: new URL("/verified", config.APP_URL).href, captchaToken: v.data.captchaToken } });
  if (error) {
    if (verificationResendIsNeutral(error.code)) {
      res.status(202).json(neutral); return;
    }
    res.status(error.status === 429 ? 429 : 503).json({ error: "verification_delivery_unavailable" }); return;
  }
  res.status(202).json(neutral);
}));
// Existing accounts only; delivery outcomes are deliberately indistinguishable.
app.post("/auth/passwordless/email", limiter, wrap(async (req, res) => {
  const parsed = z.object({ email, captchaToken }).strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Valid email required" }); return; }
  if(!await permitAccountAttempt(req,res,"email-delivery",parsed.data.email))return;
  const options = passwordlessRequestOptions(new URL("/verified", config.APP_URL).href);
  try {
    await publicAuthClient(boundedAuthProviderFetch()).auth.signInWithOtp({ email: parsed.data.email,
      options: { ...options, captchaToken: parsed.data.captchaToken } });
  } catch { /* Do not expose account-dependent delivery errors. */ }
  res.status(202).json(neutral);
}));
// New customers only need an email. The provider issues the code and may create
// the account. This route does not accept a password, phone, or privilege claim.
// Requesting it again is the resend. Existing-account sign-in stays on
// /auth/passwordless/email with shouldCreateUser false.
app.post("/auth/passwordless/register", limiter, wrap(async (req, res) => {
  if (passwordlessRegistrationClaimsRejected(req.body)) {
    res.status(400).json({ error: "registration_privilege_rejected" });
    return;
  }
  const parsed = z.object({ email, captchaToken }).strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Valid email required" }); return; }
  if (!await permitAccountAttempt(req, res, "email-delivery", parsed.data.email)) return;
  const options = passwordlessRegistrationOptions(new URL("/verified", config.APP_URL).href);
  let error: { status?: number; code?: string } | null = null;
  try {
    const result = await publicAuthClient(boundedAuthProviderFetch()).auth.signInWithOtp({
      email: parsed.data.email,
      options: { ...options, captchaToken: parsed.data.captchaToken },
    });
    error = result.error;
  } catch {
    res.status(503).json({ error: "registration_unavailable" });
    return;
  }
  if (error && !passwordlessRegistrationReplyIsNeutral(error.code)) {
    res.status(error.status === 429 ? 429 : 503).json({
      error: error.status === 429 ? "too_many_requests" : "registration_unavailable",
    });
    return;
  }
  res.status(202).json(neutral);
}));
app.post("/auth/passwordless/link", limiter, wrap(async (req, res) => {
  if (!config.IDENTITY_EMAIL_LINK_SIGN_IN) { res.status(404).json({ error: "not_found" }); return; }
  const parsed = z.object({ email, codeChallenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/), captchaToken }).strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "invalid_email_link_request" }); return; }
  if (!await permitAccountAttempt(req, res, "email-delivery", parsed.data.email)) return;
  await deliverEmailSignInLink({
    providerUrl: config.SUPABASE_URL,
    publishableKey: config.SUPABASE_PUBLISHABLE_KEY,
    appUrl: config.APP_URL,
  }, parsed.data);
  res.status(202).json(neutral);
}));
app.post("/auth/forgot", limiter, wrap(async (req, res) => {
  const v = z.object({ email, captchaToken }).safeParse(req.body);
  if (!v.success) { res.status(400).json({ error: "Valid email required" }); return; }
  if(!await permitAccountAttempt(req,res,"email-delivery",v.data.email))return;
  const { error } = await publicAuthClient(boundedAuthProviderFetch()).auth.resetPasswordForEmail(v.data.email, {
    redirectTo: new URL("/reset", config.APP_URL).href, captchaToken: v.data.captchaToken,
  });
  if (error) {
    if (passwordRecoveryRequestIsNeutral(error.code)) {
      res.status(202).json(neutral); return;
    }
    res.status(error.status === 429 ? 429 : 503).json({ error: "recovery_delivery_unavailable" }); return;
  }
  res.status(202).json(neutral);
}));
app.post("/auth/login", limiter, wrap(async (req, res) => {
  const v = z.object({ email, password: z.string().max(128), captchaToken }).safeParse(req.body);
  const denied = { error: "invalid_credentials" };
  if (!v.success) { res.status(401).json(denied); return; }
  if(!await permitAccountAttempt(req,res,"login",v.data.email))return;
  await passwordSignIn(req,res,v.data);
}));
async function passwordSignIn(req:Request,res:Response,input:{email:string;password:string;captchaToken?:string},expectedId?:string) {
  const denied = { error: "invalid_credentials" };
  const { email: address, password, captchaToken: proof } = input;
  const { data, error } = await publicAuthClient(boundedAuthProviderFetch()).auth.signInWithPassword({ email: address, password,
    options: { captchaToken: proof } });
  if (error?.status === 429) { res.status(429).json({ error: "too_many_requests" }); return; }
  if (isAuthRetryableFetchError(error) || (error && (error.status ?? 0) >= 500)) {
    res.status(503).json({ error: "authentication_unavailable" }); return;
  }
  // Keep the public credential response uniform without weakening the provider's
  // verification gate or translating throttling and outages into bad passwords.
  if (error || !data.session || !data.user?.email_confirmed_at ||
      !authenticatedPermanentIdentity(data.session.access_token, data.user.id, data.user.is_anonymous) ||
      (expectedId !== undefined && data.user.id !== expectedId)) {
    if (expectedId && data.session) await confirmProviderLogout("local",data.session.access_token);
    res.status(401).json(denied);
    if (config.IDENTITY_LOGIN_DENIAL_SIGNAL) {
      void observePasswordDenial(config.IDENTITY_RATE_SECRET??"",ipKeyGenerator(req.ip??""),error);
    }
    return;
  }
  await audit("login", data.user.id);
  res.json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at });
}
if (config.IDENTITY_CUSTOMER_USERNAME) {
  app.post("/auth/login/username", limiter, wrap(async (req,res) => {
    const parsed = z.strictObject({ username, password:z.string().max(128), captchaToken }).safeParse(req.body);
    if (!parsed.success) { res.status(401).json({error:"invalid_credentials"}); return; }
    const input = parsed.data;
    if (!await permitAccountAttempt(req,res,"login",input.username)) return;
    const mapping = await admin.rpc("identity_resolve_customer_username",{p_username:input.username})
      .abortSignal(AbortSignal.timeout(4000));
    if (mapping.error) { res.status(503).json({error:"authentication_unavailable"}); return; }
    if (mapping.data === null) { res.status(401).json({error:"invalid_credentials"}); return; }
    const account = usernameMapping.safeParse(mapping.data);
    if (!account.success) { res.status(503).json({error:"authentication_unavailable"}); return; }
    if (!await permitAccountAttempt(req,res,"login",account.data.email)) return;
    await passwordSignIn(req,res,{...input,email:account.data.email},account.data.user_id);
  }));
  app.put("/account/username", limiter, guard(), wrap(async (req,res) => {
    const p = principal(req);
    if (p.role !== "customer" || !("email" in p.contact)) { res.status(403).json({error:"username_unavailable"}); return; }
    const parsed = z.strictObject({ username, password:z.string().min(1).max(128), captchaToken }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({error:"invalid_username_request"}); return; }
    if (!await permitAccountAttempt(req,res,"login",p.contact.email)) return;
    const proof = await publicAuthClient(boundedAuthProviderFetch()).auth.signInWithPassword({
      email:p.contact.email,password:parsed.data.password,options:{captchaToken:parsed.data.captchaToken},
    });
    if (proof.error?.status === 429) { res.status(429).json({error:"too_many_requests"}); return; }
    if (isAuthRetryableFetchError(proof.error) || (proof.error && (proof.error.status??0)>=500)) {
      res.status(503).json({error:"authentication_unavailable"}); return;
    }
    if (proof.data.session && !await confirmProviderLogout("local",proof.data.session.access_token)) {
      res.status(502).json({error:"reauthentication_cleanup_failed"}); return;
    }
    if (proof.error || !proof.data.session || proof.data.user?.id !== p.uid) {
      res.status(401).json({error:"current_password_invalid"}); return;
    }
    const result = await admin.rpc("identity_claim_customer_username",{
      p_user:p.uid,p_session:p.sessionId,p_username:parsed.data.username,
    }).abortSignal(AbortSignal.timeout(4000));
    if (result.error || typeof result.data !== "boolean") { res.status(503).json({error:"username_unavailable"}); return; }
    if (!result.data) { res.status(409).json({error:"username_unavailable"}); return; }
    res.json({username:parsed.data.username});
  }));
}
const refreshSingleFlight = createRefreshSingleFlight();
app.post("/auth/refresh", limiter, wrap(async (req, res) => {
  const v = z.object({ refresh_token: refreshCredentialSchema }).safeParse(req.body);
  if (!v.success) { res.status(401).json({ error: "session_expired" }); return; }
  const { data, error, deadlineElapsed } = await refreshSingleFlight(v.data.refresh_token, async () => {
    const deadline = refreshProviderDeadline();
    const result = await publicAuthClient(deadline.request).auth.refreshSession({ refresh_token: v.data.refresh_token });
    return { ...result, deadlineElapsed: deadline.signal.aborted };
  });
  if (error?.status === 429) { res.status(429).json({ error: "too_many_requests" }); return; }
  if (deadlineElapsed || error?.status === 408 ||
      isAuthRetryableFetchError(error) || (error && (error.status ?? 0) >= 500)) {
    res.status(503).json({ error: "authentication_unavailable" }); return;
  }
  if (error || !data.session || !data.user || !verifiedContact(data.user, config.IDENTITY_ALLOW_PHONE_ONLY)) { res.status(401).json({ error: "session_expired" }); return; }
  // A successful refresh by itself is insufficient: bind the returned JWT to
  // the provider-verified user, then require its session to remain active.
  // Never return freshly rotated credentials while this check is unresolved.
  const refreshedToken=data.session.access_token;
  const {data:verified,error:verificationError}=await publicAuthClient(boundedAuthProviderFetch()).auth.getUser(refreshedToken);
  if(isAuthRetryableFetchError(verificationError) || (verificationError && (verificationError.status??0)>=500)){
    res.status(503).json({error:"authentication_unavailable"});return;
  }
  if(verificationError||!verified.user){
    res.status(401).json({error:"session_expired"});return;
  }
  const binding=refreshedSessionBinding({
    accessToken:refreshedToken,refreshUserId:data.user.id,
    verifiedUserId:verified.user.id,verifiedUserAnonymous:verified.user.is_anonymous,
    verifiedContactConfirmed:Boolean(verifiedContact(verified.user, config.IDENTITY_ALLOW_PHONE_ONLY)),
  });
  if(!binding){res.status(401).json({error:"session_expired"});return;}
  const decision=await checkedSessionInventory(binding.userId,binding.sessionId);
  if(decision==="unavailable"){res.status(503).json({error:"session_validation_unavailable"});return;}
  if(decision!=="active"){res.status(401).json({error:decision==="expired"?"session_expired":decision==="restricted"?"session_limit_reached":"session_revoked"});return;}
  res.json({ access_token:refreshedToken, refresh_token:data.session.refresh_token,
    expires_at:data.session.expires_at });
}));
async function confirmProviderLogout(scope: "local" | "global" | "others", token: string): Promise<boolean> {
  try {
    const reply = await fetch(`${config.SUPABASE_URL}/auth/v1/logout?scope=${scope}`, {
      method: "POST",
      headers: { apikey: config.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (reply.status === 204) return true;
    await reply.body?.cancel();
  } catch { /* A failed request or redirect cannot confirm provider logout. */ }
  return false;
}
async function proveLifecyclePassword(req:Request,res:Response,password:string,proof?:string):Promise<boolean> {
  const p=principal(req);
  const {data,error}=await publicAuthClient(boundedAuthProviderFetch()).auth.signInWithPassword({
    ...p.contact,password,options:{captchaToken:proof},
  });
  if (error?.status===429) { res.status(429).json({error:"too_many_requests"}); return false; }
  if (isAuthRetryableFetchError(error) || (error && (error.status??0)>=500)) {
    res.status(503).json({error:"reauthentication_unavailable"}); return false;
  }
  if (data.session && !await confirmProviderLogout("local",data.session.access_token)) {
    res.status(502).json({error:"reauthentication_cleanup_failed"}); return false;
  }
  if (error || !data.session || data.user?.id!==p.uid) {
    res.status(401).json({error:"reauthentication_failed"}); return false;
  }
  return true;
}
app.post("/auth/logout", guard("customer", true), wrap(async (req, res) => {
  const parsed = z.object({ scope: z.enum(["local", "global", "others"]).default("local") }).safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "invalid_logout_scope" }); return; }
  if (!await confirmProviderLogout(parsed.data.scope,principal(req).token)) {
    res.status(502).json({ error: "logout_not_confirmed" }); return;
  }
  await audit("logout", principal(req).uid);
  res.json({ message: parsed.data.scope === "others" ? "Other sessions signed out" : "Signed out", scope: parsed.data.scope });
}));
app.post("/auth/change-password", guard(), limiter, wrap(async (req, res) => {
  const valid = z.object({ current_password: z.string().min(1).max(128),
    new_password: newPassword, captchaToken }).safeParse(req.body);
  if (!valid.success) { res.status(400).json({ error: "Enter your current password and a new password of at least 12 characters and at most 72 UTF-8 bytes." }); return; }
  const p = principal(req);
  const temporary = await publicAuthClient(boundedAuthProviderFetch()).auth.signInWithPassword({
    ...p.contact, password: valid.data.current_password,
    options: { captchaToken: valid.data.captchaToken },
  });
  const proofError = temporary.error;
  if (proofError?.status === 429) { res.status(429).json({ error: "too_many_requests" }); return; }
  if (isAuthRetryableFetchError(proofError) || (proofError && (proofError.status ?? 0) >= 500)) {
    res.status(503).json({ error: "password_proof_unavailable" }); return;
  }
  if (proofError || !temporary.data.session?.access_token ||
      temporary.data.user.id !== p.uid) {
    res.status(401).json({ error: "current_password_invalid" }); return;
  }
  // Terminate the authentication session created solely to check the current password.
  if (!await confirmProviderLogout("local",temporary.data.session.access_token)) {
    res.status(502).json({ error: "reauthentication_cleanup_failed" }); return;
  }
  // Use the guarded original session, never the short-lived password-proof
  // session or an admin key. Auth owns its own MFA/reauthentication policy and
  // can emit its configured password-change notice on this self-service path.
  const update = await fetch(`${config.SUPABASE_URL}/auth/v1/user`, {
    method: "PUT",
    headers: { apikey: config.SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${p.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      password: valid.data.new_password,
      current_password: valid.data.current_password,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!update || update.status >= 500) {
    res.status(502).json({ error: "password_update_unconfirmed" }); return;
  }
  const providerResult: unknown = await update.json().catch(() => null);
  if (!update.ok) {
    const code = z.object({ error_code: z.string().optional() }).safeParse(providerResult);
    const policy = code.success ? code.data.error_code : undefined;
    if (policy === "reauthentication_needed" || policy === "insufficient_aal") {
      res.status(409).json({ error: "password_reauthentication_required" }); return;
    }
    if (policy === "current_password_mismatch" || policy === "current_password_required") {
      res.status(401).json({ error: "current_password_invalid" }); return;
    }
    if (policy === "same_password" || policy === "weak_password") {
      res.status(400).json({ error: "new_password_not_accepted" }); return;
    }
    res.status(503).json({ error: "password_not_updated" }); return;
  }
  const owner = z.object({ id: z.string().uuid() }).safeParse(providerResult);
  if (!owner.success || owner.data.id !== p.uid) {
    res.status(502).json({ error: "password_update_unconfirmed" }); return;
  }
  let signedOut = await confirmProviderLogout("global",p.token);
  if (!signedOut) {
    // The provider may already have revoked the sessions. A refused
    // logout with the former bearer proves nothing by itself.
    try {
      const outcome = await admin.rpc("identity_confirm_no_sessions", { p_user: p.uid })
        .abortSignal(AbortSignal.timeout(4000));
      signedOut = !outcome.error && outcome.data === true;
    } catch { /* Leave the sign-out outcome unconfirmed. */ }
  }
  await audit("password_changed", p.uid);
  if (!signedOut) { res.status(502).json({ error: "password_changed_session_revoke_unconfirmed" }); return; }
  res.json({ updated: true, signedOut: true });
}));
// An authenticated, verified identity at AAL1 can report loss of all MFA
// factors, but this endpoint never changes MFA, roles, sessions or entitlements.
// Any later decision must be implemented as a separate audited review process.
app.post("/account/mfa/recovery-request", limiter, guard("customer", true), wrap(async (req, res) => {
  const body = z.object({}).strict().safeParse(req.body ?? {});
  if (!body.success) { res.status(400).json({error:"invalid_recovery_request"}); return; }
  const p = principal(req);
  if (!canRequestLostMfaRecovery({
    role:p.role, sessionId:p.sessionId, emailConfirmed:true,
    aal:p.aal, hasVerifiedTotp:Boolean(p.totpFactorId),
  })) { res.status(409).json({error:"mfa_recovery_not_applicable"}); return; }
  const signal = AbortSignal.timeout(4_000);
  const result = await admin.rpc("identity_request_mfa_recovery", {
    p_actor:p.uid,p_session:p.sessionId,p_role:p.role,
  }).abortSignal(signal).then(value => value, () => null);
  if (signal.aborted || !result || result.error || result.data !== true) {
    res.status(503).json({error:"recovery_intake_unavailable"}); return;
  }
  res.status(202).json({requested:true,message:"Recovery request recorded. Access remains protected by MFA."});
}));
app.get("/me", guard("customer", true), (req, res) => {
  const p = principal(req);
  if (p.totpFactorId && p.aal !== "aal2") {
    res.json({ mfa_required: true, mfa_factor_id: p.totpFactorId }); return;
  }
  if (p.smsFactorId && p.aal !== "aal2") {
    res.json({ mfa_required: true, mfa_factor_id: p.smsFactorId, mfa_factor_type: "sms" }); return;
  }
  res.json({ id: p.uid, email: p.email, role: p.role, mfa_enabled: Boolean(p.totpFactorId || p.smsFactorId) });
});
const accountSessionRow = z.object({
  id:z.string().uuid(), created_at:z.iso.datetime({offset:true}).nullable(),
  updated_at:z.iso.datetime({offset:true}).nullable(), current_session:z.boolean(),
});
const accountSessionMetadata = accountSessionRow.extend({
  last_refreshed_at:z.iso.datetime({offset:true}).nullable(),
  session_kind:z.enum(["account","connected_application"]),
});
app.get("/account/sessions", guard(), wrap(async (req, res) => {
  const current = principal(req).sessionId;
  if (!current) { res.status(401).json({error:"invalid_session"}); return; }
  const metadata = config.IDENTITY_SESSION_INVENTORY_METADATA;
  const {data,error} = await admin.rpc(metadata ? "identity_list_session_metadata" : "identity_list_sessions",
    {p_user:principal(req).uid,p_current:current}).abortSignal(AbortSignal.timeout(4000));
  const rows = z.array(metadata ? accountSessionMetadata : accountSessionRow).safeParse(data);
  if (error || !rows.success) { res.status(503).json({error:"sessions_unavailable"}); return; }
  const currentRows = rows.data.filter(row=>row.current_session);
  if (!currentRows.length) { res.status(401).json({error:"session_revoked"}); return; }
  if (currentRows.length !== 1 || currentRows[0]?.id !== current ||
      new Set(rows.data.map(row=>row.id)).size !== rows.data.length) {
    res.status(503).json({error:"sessions_unavailable"}); return;
  }
  res.json({sessions:rows.data});
}));
// This scoped view deliberately excludes direct provider sign-ins and raw audit metadata.
const recordedPasswordSignIns = z.array(z.strictObject({
  signed_in_at: z.iso.datetime({ offset: true }),
})).max(25);
app.get("/account/recorded-password-sign-ins", limiter, guard(), wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const p = principal(req);
  if (!p.sessionId) { res.status(401).json({ error: "invalid_session" }); return; }
  const signal = AbortSignal.timeout(4_000);
  const result = await admin.rpc("identity_list_recorded_password_signins", {
    p_user: p.uid, p_current: p.sessionId,
  }).abortSignal(signal).then(value => value, () => null);
  // This JSON RPC does not page: a partial or deferred result is not history.
  if (signal.aborted || !result || result.error || result.status !== 200) {
    res.status(503).json({ error: "recorded_sign_ins_unavailable" }); return;
  }
  if (result.data === null) { res.status(401).json({ error: "session_revoked" }); return; }
  const entries = recordedPasswordSignIns.safeParse(result.data);
  if (!entries.success) { res.status(503).json({ error: "recorded_sign_ins_unavailable" }); return; }
  res.json({ source: "identity_api_password", days: 30, entries: entries.data });
}));
app.delete("/account/sessions/:id", limiter, guard(), wrap(async (req,res) => {
  const current = principal(req).sessionId;
  const target = z.string().uuid().safeParse(req.params.id);
  if (!current) { res.status(401).json({error:"invalid_session"}); return; }
  if (!target.success || target.data === current) { res.status(400).json({error:"invalid_target_session"}); return; }
  const {data,error} = await admin.rpc("identity_revoke_session", {p_user:principal(req).uid,p_current:current,p_target:target.data});
  if (error) { res.status(503).json({error:"session_revocation_unavailable"}); return; }
  if (data !== true) { res.status(404).json({error:"session_not_found"}); return; }
  // The revocation RPC writes the audit event atomically with deletion.
  res.status(204).end();
}));
// Allow only removal of a social identity when the current email/password
// sign-in remains usable. Supabase owns the identity mutation and its audit.
if (config.IDENTITY_SOCIAL_UNLINK) {
  app.delete("/account/connected-identities/:id", limiter, guard(), wrap(async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    const input = z.strictObject({ current_password: z.string().min(1).max(128), captchaToken }).safeParse(req.body);
    if (!id.success || !input.success) { res.status(400).json({ error: "invalid_unlink_request" }); return; }
    const p = principal(req);
    if (p.aal !== "aal2" || !p.totpFactorId || !p.email) {
      res.status(403).json({ error: "unlink_requires_verified_email_and_mfa" }); return;
    }

    const authUrl = `${config.SUPABASE_URL}/auth/v1`;
    const verified = await publicAuthClient(boundedAuthProviderFetch()).auth.getUser(p.token);
    const user = verified.data.user;
    if (verified.error || user?.id !== p.uid || !Array.isArray(user.identities)) {
      res.status(503).json({ error: "connected_identities_unavailable" }); return;
    }
    const target = user.identities.find(row => row.identity_id === id.data && row.user_id === p.uid);
    const fallback = user.identities.find(row => row.user_id === p.uid && row.provider === "email" &&
      typeof row.identity_data?.email === "string" && row.identity_data.email.toLowerCase() === p.email.toLowerCase());
    if (!target || !["google", "apple", "facebook"].includes(target.provider) || !fallback) {
      res.status(409).json({ error: "identity_unlink_unavailable" }); return;
    }

    const proof = await publicAuthClient(boundedAuthProviderFetch()).auth.signInWithPassword({
      email: p.email, password: input.data.current_password,
      options: { captchaToken: input.data.captchaToken },
    });
    if (proof.error?.status === 429) { res.status(429).json({ error: "too_many_requests" }); return; }
    if (isAuthRetryableFetchError(proof.error) || (proof.error && (proof.error.status ?? 0) >= 500)) {
      res.status(503).json({ error: "reauthentication_unavailable" }); return;
    }
    if (proof.error || !proof.data.session?.access_token || proof.data.user?.id !== p.uid) {
      res.status(401).json({ error: "current_password_invalid" }); return;
    }
    const headers = (token: string) => ({
      apikey: config.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}`,
    });
    if (!await confirmProviderLogout("local", proof.data.session.access_token)) {
      res.status(502).json({ error: "reauthentication_cleanup_failed" }); return;
    }

    const removed = await fetch(`${authUrl}/user/identities/${id.data}`, {
      method: "DELETE", headers: headers(p.token), redirect: "error", signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    if (!removed?.ok) { res.status(502).json({ error: "identity_unlink_unconfirmed" }); return; }
    await removed.body?.cancel();

    // A successful transport response alone does not prove the account's
    // final state. Inspect the exact target and previously verified fallback
    // while the caller token is still active; revoke sessions even if the
    // postcondition cannot be confirmed.
    let confirmed = false;
    try {
      const fresh = await fetch(`${authUrl}/user`, {
        headers: headers(p.token), cache: "no-store", redirect: "error",
        signal: AbortSignal.timeout(4000),
      });
      if (fresh.ok) {
        const state = z.object({
          id: z.string().uuid(),
          email: z.string(),
          email_confirmed_at: z.string().min(1),
          identities: z.array(z.object({
            identity_id: z.string().uuid(), user_id: z.string().uuid(),
            provider: z.string(), identity_data: z.object({ email: z.string().optional() }).nullish(),
          })).max(100),
        }).safeParse(await fresh.json());
        const expectedEmail = p.email.toLowerCase();
        if (state.success && state.data.id === p.uid && state.data.email.toLowerCase() === expectedEmail) {
          confirmed = !state.data.identities.some(row => row.identity_id === id.data) &&
            state.data.identities.some(row => row.identity_id === fallback.identity_id &&
              row.user_id === p.uid && row.provider === "email" &&
              row.identity_data?.email?.toLowerCase() === expectedEmail);
        }
      } else {
        await fresh.body?.cancel();
      }
    } catch { /* Leave the account state unconfirmed and still revoke sessions. */ }
    let signedOut = await confirmProviderLogout("global", p.token);
    if (!signedOut) {
      try {
        const result = await admin.rpc("identity_confirm_no_sessions", { p_user: p.uid })
          .abortSignal(AbortSignal.timeout(4000));
        signedOut = !result.error && result.data === true;
      } catch { /* Do not report confirmed revocation. */ }
    }
    await audit(confirmed ? "social_identity_unlinked" : "social_identity_unlink_unconfirmed", p.uid);
    if (!confirmed) { res.status(502).json({ error: "identity_unlink_postcondition_unconfirmed" }); return; }
    if (!signedOut) { res.status(502).json({ error: "identity_unlinked_session_revoke_unconfirmed" }); return; }
    res.json({ unlinked: true, signedOut: true });
  }));
}

const storedProfileName = z.strictObject({display_name: z.string()});
async function readIdentityProfile(uid: string) {
  const signal = AbortSignal.timeout(4_000);
  const result = await admin.from("identity_profiles").select("display_name")
    .eq("user_id", uid).abortSignal(signal).maybeSingle().then(value => value, () => null);
  if (signal.aborted || !result || result.error) return {ok:false} as const;
  if (result.data === null) return {ok:true, data:null} as const;
  const stored = storedProfileName.safeParse(result.data);
  return stored.success ? {ok:true, data:stored.data} as const : {ok:false} as const;
}
app.get("/account/profile", guard(), wrap(async (req, res) => {
  const stored = await readIdentityProfile(principal(req).uid);
  if (!stored.ok || (stored.data !== null && stored.data.display_name.length > 80)) {
    res.status(503).json({error:"profile_unavailable"}); return;
  }
  res.json(stored.data ?? {display_name:""});
}));
app.patch("/account/profile", limiter, guard(), wrap(async (req, res) => {
  const v = z.strictObject({ display_name: z.string().trim().max(80) }).safeParse(req.body);
  if (!v.success) { res.status(400).json({ error: "Invalid display name" }); return; }
  const signal = AbortSignal.timeout(4_000);
  const result = await admin.from("identity_profiles")
    .upsert({user_id:principal(req).uid,display_name:v.data.display_name})
    .select("display_name").abortSignal(signal).single().then(value => value, () => null);
  const stored = storedProfileName.safeParse(result?.data);
  if (signal.aborted || !result || result.error || !stored.success ||
      stored.data.display_name !== v.data.display_name) {
    res.status(503).json({error:"profile_save_not_confirmed"}); return;
  }
  res.json({message:"Profile saved",display_name:stored.data.display_name});
}));
const communicationPreferencesInput = z.object({ optional_email_updates: z.boolean() }).strict();
async function readCommunicationPreferences(uid: string) {
  const { data, error } = await admin.from("identity_communication_preferences")
    .select("optional_email_updates").eq("user_id", uid)
    .abortSignal(AbortSignal.timeout(4000)).maybeSingle();
  if (error) return null;
  if (data === null) return { optional_email_updates: false };
  const parsed = communicationPreferencesInput.safeParse(data);
  return parsed.success ? parsed.data : null;
}
app.get("/account/communication-preferences", guard(), wrap(async (req, res) => {
  const value = await readCommunicationPreferences(principal(req).uid);
  if (!value) { res.status(503).json({ error: "communication_preferences_unavailable" }); return; }
  res.json(value);
}));
app.patch("/account/communication-preferences", limiter, guard(), wrap(async (req, res) => {
  const input = communicationPreferencesInput.safeParse(req.body);
  const p = principal(req);
  if (!input.success) { res.status(400).json({ error: "invalid_communication_preferences" }); return; }
  const { data, error } = await admin.rpc("identity_set_communication_preferences", {
    p_user: p.uid, p_session: p.sessionId, p_optional_email_updates: input.data.optional_email_updates,
  }).abortSignal(AbortSignal.timeout(5000));
  if (error) { res.status(503).json({ error: "communication_preferences_unconfirmed" }); return; }
  if (data === null) { res.status(401).json({ error: "invalid_session" }); return; }
  if (data !== input.data.optional_email_updates) {
    res.status(503).json({ error: "communication_preferences_unconfirmed" }); return;
  }
  res.json(input.data);
}));
const policyVersion = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/);
const policyDigest = z.string().regex(/^[0-9a-f]{64}$/);
const policyRecordedAt = z.iso.datetime({ offset: true });
const currentPolicyReceipts = z.array(z.strictObject({
  kind: z.enum(["terms", "privacy_notice"]),
  version: policyVersion, document_sha256: policyDigest,
  recorded_at: policyRecordedAt.nullable(),
})).max(2).refine(rows => new Set(rows.map(row => row.kind)).size === rows.length);
const policyReceiptInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("terms"), action: z.literal("accept_terms"),
    version: policyVersion, document_sha256: policyDigest,
  }),
  z.strictObject({
    kind: z.literal("privacy_notice"), action: z.literal("acknowledge_privacy_notice"),
    version: policyVersion, document_sha256: policyDigest,
  }),
]);

if (config.IDENTITY_POLICY_RECEIPTS) {
  app.get("/account/policy-receipts", limiter, guard(), wrap(async (req, res) => {
    const p = principal(req);
    const { data, error } = await admin.rpc("identity_list_current_policy_receipts", {
      p_user: p.uid, p_session: p.sessionId,
    }).abortSignal(AbortSignal.timeout(4000));
    if (!error && data === null) { res.status(401).json({ error: "invalid_session" }); return; }
    const parsed = currentPolicyReceipts.safeParse(data);
    if (error || !parsed.success) { res.status(503).json({ error: "policy_receipts_unavailable" }); return; }
    res.json({ documents: parsed.data });
  }));
  app.post("/account/policy-receipts", limiter, guard(), wrap(async (req, res) => {
    const parsed = policyReceiptInput.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_policy_receipt" }); return; }
    const p = principal(req);
    const { kind, version, document_sha256, action } = parsed.data;
    const { data, error } = await admin.rpc("identity_record_policy_receipt", {
      p_user: p.uid, p_session: p.sessionId, p_kind: kind, p_version: version,
      p_digest: document_sha256, p_action: action,
    }).abortSignal(AbortSignal.timeout(5000));
    if (!error && data === null) { res.status(409).json({ error: "policy_or_session_changed" }); return; }
    const recordedAt = policyRecordedAt.safeParse(data);
    if (error || !recordedAt.success) { res.status(503).json({ error: "policy_receipt_unconfirmed" }); return; }
    res.json({ kind, version, document_sha256, recorded_at: recordedAt.data });
  }));
}
app.get("/account/billing/plans",guard(),wrap(async(_req,res)=>{
 const plans=parseCheckoutPlans(process.env.STRIPE_CHECKOUT_PLANS);
 res.json({plans:process.env.STRIPE_SECRET_KEY?plans.map(p=>({id:p.id})):[]});
}));
app.post("/account/billing/checkout",limiter,guard(),wrap(async(req,res)=>{
 const input=z.object({plan:z.string().max(64),attempt:z.string().uuid()}).strict().safeParse(req.body);
 if(!input.success){res.status(400).json({error:"invalid_checkout"});return;}
 const secret=process.env.STRIPE_SECRET_KEY;
 if(!secret||!hooks.listSubscriptions){res.status(503).json({error:"billing_not_connected"});return;}
 const plan=parseCheckoutPlans(process.env.STRIPE_CHECKOUT_PLANS).find(p=>p.id===input.data.plan);
 if(!plan){res.status(404).json({error:"plan_not_found"});return;}
 const uid=principal(req).uid;
 const provider=createCheckoutProvider(secret,config.APP_URL);
 const {data:stored,error:readError}=await admin.from("identity_stripe_customers").select("stripe_customer_id").eq("user_id",uid).maybeSingle();
 if(readError){res.status(503).json({error:"customer_lookup_unavailable"});return;}
 let customer=stored?.stripe_customer_id;
 if(!customer){
  const created=await provider.createCustomer(uid);
  const {error:writeError}=await admin.from("identity_stripe_customers").insert({user_id:uid,stripe_customer_id:created});
  if(writeError&&writeError.code!=="23505"){res.status(503).json({error:"customer_mapping_unavailable"});return;}
  const {data:confirmed,error:confirmError}=await admin.from("identity_stripe_customers").select("stripe_customer_id").eq("user_id",uid).single();
  if(confirmError||!confirmed?.stripe_customer_id){res.status(503).json({error:"customer_mapping_unconfirmed"});return;}
  customer=confirmed.stripe_customer_id;
 }
 if(typeof customer!=="string"){res.status(503).json({error:"customer_mapping_unconfirmed"});return;}
 const subscriptions=await hooks.listSubscriptions(uid);
 if(subscriptions.some(s=>s.status!=="cancelled"||Boolean(s.accessUntil&&Date.parse(s.accessUntil)>Date.now()))){
  res.status(409).json({error:"existing_subscription"});return;
 }
 const url=await provider.checkout(uid,customer,plan,input.data.attempt);
 res.status(201).json({url});
}));
// Entitlements are derived from the authenticated customer's current provider state,
// never from a checkout redirect or a webhook receipt alone.
app.get("/account/deletion-readiness",guard(),wrap(async(req,res)=>{
 const p=principal(req);
 if(p.role!=="customer"){res.status(403).json({error:"privileged_account"});return;}
 const {data,error}=await admin.rpc("identity_deletion_conflicts",{p_user:p.uid});
 if(error||!Array.isArray(data)){res.status(503).json({error:"ownership_check_unavailable"});return;}
 const {data: productCleanupPending,error: productError}=await admin.rpc(
   "identity_has_product_erasure_dependencies",{p_user:p.uid});
 if(productError||typeof productCleanupPending!=="boolean"){
   res.status(503).json({error:"product_cleanup_check_unavailable"});return;
 }
 const subscriptions=hooks.listSubscriptions?await hooks.listSubscriptions(p.uid):null;
 res.json({ownershipConflicts:data,productCleanupPending,billingConnected:subscriptions!==null,storeAcknowledgementRequired:subscriptions===null?null:storeSubscriptionsRequireAcknowledgement(subscriptions),canRequestDeletion:data.length===0&&!productCleanupPending&&subscriptions!==null&&Boolean(hooks.deleteUserData&&hooks.cancelSubscription)});
}));
app.get("/account/entitlements",guard(),wrap(async(req,res)=>{
 if(!hooks.listSubscriptions){res.status(503).json({error:"billing_not_connected"});return;}
 const subscriptions=await hooks.listSubscriptions(principal(req).uid);
 const now=Date.now();
 const grants=subscriptions.filter(s=>s.accessUntil!==null && Number.isFinite(Date.parse(s.accessUntil)) && Date.parse(s.accessUntil)>now && (s.status==="active"||s.status==="cancelled")).map(s=>({subscriptionId:s.id,plan:s.plan,accessUntil:s.accessUntil}));
 res.json({active:grants.length>0,grants});
}));
app.get("/account/subscriptions", guard(), wrap(async (req, res) => {
  if (!hooks.listSubscriptions) { res.status(501).json({ error: "billing_not_connected" }); return; }
  res.json({ subscriptions: await hooks.listSubscriptions(principal(req).uid) });
}));
app.post("/account/subscriptions/:id/cancel", limiter, guard(), wrap(async (req, res) => {
  if (!hooks.listSubscriptions || !hooks.cancelSubscription) { res.status(501).json({ error: "billing_not_connected" }); return; }
  const uid = principal(req).uid;
  const current = (await hooks.listSubscriptions(uid)).find(x => x.id === req.params.id);
  if (!current) { res.status(404).json({ error: "subscription_not_found" }); return; }
  if (current.store !== "direct") {
    res.status(409).json({ error: "store_managed_subscription", manageUrl: current.manageUrl }); return;
  }
  try {
    const result = await cancelDirectSubscriptionVerified(hooks, uid, current);
    await audit("subscription_cancelled", uid);
    res.json({ cancelled: true, accessUntil: result.accessUntil });
  } catch (e) {
    if (e instanceof AuditUnavailableError) throw e;
    res.status(502).json({ error: e instanceof BillingVerificationError
      ? e.code : "cancellation_not_confirmed" });
  }
}));
const policyExportPage = z.array(z.strictObject({
  kind: z.enum(["terms", "privacy_notice"]), version: policyVersion,
  document_sha256: policyDigest, recorded_at: policyRecordedAt,
})).max(200);
async function exportPolicyReceipts(uid: string, session: string | undefined, signal: AbortSignal) {
  if (!session) return null;
  try {
    const pages = [];
    for (const kind of ["terms", "privacy_notice"] as const) {
      pages.push(await collectPages(async after => {
        const { data, error } = await admin.rpc("identity_export_policy_receipt_page", {
          p_user: uid, p_session: session, p_kind: kind, p_after: after, p_limit: 200,
        }).abortSignal(signal);
        const parsed = policyExportPage.safeParse(data);
        if (signal.aborted || error || !parsed.success || parsed.data.some(row => row.kind !== kind)) {
          throw new Error("policy_receipt_export_unavailable");
        }
        return parsed.data;
      }, row => row.version));
    }
    return pages.flat();
  } catch {
    return null;
  }
}

const readAccountExport = createAccountExportReader();
const membershipExportPage = z.array(z.strictObject({
  organisation_id: z.string().uuid(),
  role: z.enum(["owner", "admin", "staff", "customer"]),
  status: z.enum(["active", "invited", "suspended"]),
  created_at: z.iso.datetime({offset:true}),
})).max(200);
app.get("/account/export", guard(), wrap(async (req, res) => {
  const p = principal(req);
  const profile = await readIdentityProfile(p.uid);
  if (!profile.ok) { res.status(503).json({ error: "profile_export_unavailable" }); return; }
  const communicationPreferences = await readCommunicationPreferences(p.uid);
  if (!communicationPreferences) {
    res.status(503).json({ error: "communication_preferences_export_unavailable" }); return;
  }
  // All export pages share one budget, rather than allowing each page
  // and record kind to start a fresh timer.
  const pagesSignal = AbortSignal.timeout(8_000);
  // Historical receipts remain exportable even if new records are disabled.
  const policyReceipts = await exportPolicyReceipts(p.uid, p.sessionId, pagesSignal);
  if (!policyReceipts) { res.status(503).json({ error: "policy_receipt_export_unavailable" }); return; }
  const ownMemberships = await collectPages(async after => {
    let query = admin.from("identity_memberships")
      .select("organisation_id,role,status,created_at").eq("user_id", p.uid)
      .order("organisation_id").limit(200);
    if (after !== null) query = query.gt("organisation_id", after);
    const {data,error} = await query.abortSignal(pagesSignal);
    const page = membershipExportPage.safeParse(data);
    if (pagesSignal.aborted || error || !page.success) throw Error("membership_export_unavailable");
    return page.data;
  }, row => row.organisation_id).catch(() => null);
  if (!ownMemberships) { res.status(503).json({ error: "membership_export_unavailable" }); return; }
  const exportAdapter = hooks.exportUserData;
  const appData = exportAdapter
    ? await readAccountExport(signal => exportAdapter.call(hooks,p.uid,signal))
    : {};
  if (appData === null) { res.status(503).json({error:"additional_export_unavailable"}); return; }
  // An adapter may supply Identity-owned billing records or a host-defined
  // subset. Its presence does not attest to a complete ecosystem export.
  const exportScope = {
    account_records: "identity",
    additional_records: exportAdapter ? "from_configured_adapter" : "not_configured",
    product_coverage: "not_verified",
  };
  await audit("data_exported", p.uid);
  res.setHeader("Content-Disposition", 'attachment; filename="my-data.json"');
  res.json({ account: { id: p.uid, email: p.email, ...("phone" in p.contact ? { phone: p.contact.phone } : {}) }, profile: profile.data ?? {}, communication_preferences: communicationPreferences, policy_receipts: policyReceipts, memberships: ownMemberships, app: appData, export_scope: exportScope });
}));
for (const hold of [
  {enabled:config.IDENTITY_CUSTOMER_DEACTIVATION,path:"/account/deactivate",confirm:"DEACTIVATE",state:"deactivated"},
  {enabled:config.IDENTITY_CUSTOMER_SOFT_DELETION,path:"/account/soft-delete",confirm:"SOFT_DELETE",state:"soft_deleted"},
] as const) {
  if (!hold.enabled) continue;
  app.post(hold.path,limiter,guard(),wrap(async(req,res)=>{
    const p=principal(req);
    if (p.role!=="customer") { res.status(403).json({error:"account_hold_unavailable"}); return; }
    const input=z.strictObject({password:z.string().min(1).max(128),confirm:z.literal(hold.confirm),captchaToken}).safeParse(req.body);
    if (!input.success) { res.status(400).json({error:"invalid_account_hold_request"}); return; }
    if ("email" in p.contact && !await permitAccountAttempt(req,res,"login",p.contact.email)) return;
    if (!await proveLifecyclePassword(req,res,input.data.password,input.data.captchaToken)) return;
    const result=await admin.rpc("identity_customer_pause_account",{
      p_user:p.uid,p_session:p.sessionId,p_disposition:hold.state,
    }).abortSignal(AbortSignal.timeout(4000));
    if (result.error || typeof result.data!=="boolean") { res.status(503).json({error:"account_hold_unconfirmed"}); return; }
    if (!result.data) { res.status(409).json({error:"account_hold_unavailable"}); return; }
    res.json({state:hold.state,signedOut:true});
  }));
}
app.delete("/account", limiter, guard(), wrap(async (req, res) => {
  const p = principal(req);
  if (p.role !== "customer") { res.status(403).json({ error: "owner_or_admin_delete_requires_privileged_process" }); return; }
  if (!hooks.listSubscriptions || !hooks.cancelSubscription || !hooks.deleteUserData) {
    res.status(501).json({ error: "account_deletion_not_configured" }); return;
  }
  const v = z.object({ password: z.string().min(1).max(128), confirm: z.literal("DELETE"),
    acknowledge_store_subscriptions: z.boolean().default(false), captchaToken }).safeParse(req.body);
  if (!v.success) { res.status(400).json({ error: "Confirmation and password required" }); return; }
  if (!await proveLifecyclePassword(req,res,v.data.password,v.data.captchaToken)) return;
  const {data: conflicts,error: conflictError}=await admin.rpc("identity_deletion_conflicts",{p_user:p.uid});
  if(conflictError || !Array.isArray(conflicts)){res.status(503).json({error:"ownership_check_unavailable"});return;}
  if(conflicts.length){res.status(409).json({error:"transfer_organisation_ownership",organisations:conflicts});return;}
  const {data: productCleanupPending,error: productError}=await admin.rpc(
    "identity_has_product_erasure_dependencies",{p_user:p.uid});
  if(productError||typeof productCleanupPending!=="boolean"){
    res.status(503).json({error:"product_cleanup_check_unavailable"});return;
  }
  if(productCleanupPending){res.status(409).json({error:"product_cleanup_pending"});return;}
  const subscriptions = await hooks.listSubscriptions(p.uid);
  if (!v.data.acknowledge_store_subscriptions &&
      storeSubscriptionsRequireAcknowledgement(subscriptions)) {
    res.status(409).json({ error: "store_subscription_needs_cancellation",
      manageUrls: subscriptions.filter(x=>x.store!=="direct" && x.status!=="cancelled").map(x=>x.manageUrl) });
    return;
  }
  // Billing cancellation and provider deletion cannot be rolled back by
  // Identity's database. Require an anonymized intent record before either.
  // This event is not a completion receipt.
  await audit("account_deletion_intent_recorded");
  // Confirm sign-out of other sessions before any billing or data mutation.
  // The current session remains available if this or any later step fails.
  if (!await confirmProviderLogout("others", p.token)) {
    res.status(502).json({ error: "session_revoke_unconfirmed" }); return;
  }
  for (const subscription of subscriptions.filter(x => x.store === "direct" && x.status !== "cancelled")) {
    try {
      await cancelDirectSubscriptionVerified(hooks, p.uid, subscription);
    } catch (e) {
      res.status(502).json({ error: e instanceof BillingVerificationError
        ? e.code : "billing_not_cancelled" }); return;
    }
  }
  const remaining = await hooks.listSubscriptions(p.uid);
  if (!directBillingIsCancelled(remaining)) {
    res.status(502).json({ error: "direct_billing_not_confirmed" }); return;
  }
  // Apple/Google recurring billing must be cancelled in the relevant store.
  // The user may explicitly acknowledge that risk without losing deletion rights.
  await hooks.deleteUserData(p.uid);
  const { error } = await admin.auth.admin.deleteUser(p.uid);
  if (error) { res.status(502).json({ error: "identity_deletion_not_confirmed" }); return; }
  await audit("account_deleted");
  res.json({ deleted: true });
}));
if (config.IDENTITY_DOMAIN_JOIN_REVIEW) {
  app.get("/v1/organisations/:id/domain-join-requests", limiter, guard(), wrap(async (req, res) => {
    const org = z.string().uuid().safeParse(req.params.id);
    const input = z.strictObject({
      after: z.string().uuid().optional(),
      limit: z.string().regex(/^(?:[1-9]|1[0-9]|2[0-5])$/).transform(Number).optional(),
    }).safeParse(req.query);
    if (!org.success || !input.success) { res.status(400).json({ error: "invalid_query" }); return; }
    const p = principal(req);
    const proof = checkFreshAuthenticator({ aal:p.aal, mfaEnrolled:Boolean(p.totpFactorId), recentMfaAt:p.recentMfaAt });
    if (!proof.ok) { res.status(proof.status).json({ error:proof.code }); return; }
    const size = input.data.limit ?? 25;
    const result = await admin.rpc("identity_review_domain_join_requests", {
      p_actor:p.uid, p_session:p.sessionId, p_organisation:org.data,
      p_after:input.data.after ?? null, p_limit:size,
    }).abortSignal(AbortSignal.timeout(4000));
    if (result.error) { res.status(503).json({ error:"domain_join_review_unavailable" }); return; }
    if (result.data === null) { res.status(404).json({ error:"not_found" }); return; }
    const rows = z.array(z.object({
      request_id:z.string().uuid(), email:z.string().email().max(254),
      requested_at:z.string().datetime({ offset:true }),
    })).max(size).safeParse(result.data);
    if (!rows.success) { res.status(503).json({ error:"domain_join_review_unavailable" }); return; }
    res.json({ requests:rows.data, next:rows.data.length===size ? rows.data.at(-1)?.request_id ?? null : null });
  }));
}
if (config.IDENTITY_DOMAIN_JOIN_INTAKE) {
  app.post("/v1/domain-join-requests", limiter, guard(), wrap(async (req, res) => {
    if (!z.strictObject({}).safeParse(req.body ?? {}).success) {
      res.status(400).json({ error: "invalid_domain_join_request" }); return;
    }
    const p = principal(req);
    if (p.email) {
      const result = await admin.rpc("identity_request_domain_join", {
        p_actor: p.uid, p_session: p.sessionId, p_email: p.email.toLowerCase(),
      }).abortSignal(AbortSignal.timeout(4000));
      if (result.error) { res.status(503).json({ error: "domain_join_request_unavailable" }); return; }
    }
    res.status(202).json({ message: "If eligible, your request will be available for review." });
  }));
}
app.post("/v1/organisations", limiter, guard(), wrap(async (req, res) => {
  const parsed = z.object({ name: z.string().trim().min(1).max(200) }).strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "invalid_organisation_name" }); return; }
  const { data, error } = await admin.rpc("identity_create_organisation", {
    p_user_id: principal(req).uid, p_name: parsed.data.name,
  });
  if (error || typeof data !== "string") { res.status(503).json({ error: "organisation_not_created" }); return; }
  res.status(201).json({ organisation: { id: data, name: parsed.data.name }, role: "owner" });
}));
const activeMembershipDiscoveryPage = z.array(z.strictObject({
  organisation_id:z.string().uuid(), role:z.enum(["owner","admin","staff","customer"]),
  status:z.literal("active"),
})).max(200);
const organisationRecord = z.strictObject({
  id:z.string().uuid(), name:z.string().min(1).refine(value=>[...value].length<=200),
});
const organisationDiscoveryPage = z.array(organisationRecord).max(100);
const organisationDetail = z.strictObject({
  organisation:organisationRecord, role:z.enum(["owner","admin","staff","customer"]),
});
app.get("/v1/organisations", guard(), wrap(async (req, res) => {
  const p = principal(req);
  // Cursor through all memberships; avoid PostgREST's implicit 1,000-row cap
  // and unbounded URL lengths from a single large IN filter.
  const signal = AbortSignal.timeout(8_000);
  const memberships = await collectPages(async after => {
    let query = admin.from("identity_memberships")
      .select("organisation_id,role,status").eq("user_id", p.uid)
      .eq("status", "active").order("organisation_id").limit(200);
    if (after !== null) query = query.gt("organisation_id", after);
    const {data,error} = await query.abortSignal(signal);
    const page = activeMembershipDiscoveryPage.safeParse(data);
    if (signal.aborted || error || !page.success) throw Error("organisations_unavailable");
    return page.data;
  }, row => row.organisation_id).catch(() => null);
  if (!memberships) { res.status(503).json({error:"organisations_unavailable"}); return; }
  const organisations: { id: string; name: string; role: string }[] = [];
  for (let offset = 0; offset < memberships.length; offset += 100) {
    const batch = memberships.slice(offset, offset + 100);
    const roles = new Map(batch.map(m => [m.organisation_id, m.role]));
    const result = await admin.from("identity_organisations").select("id,name")
      .in("id", [...roles.keys()]).abortSignal(signal).then(value=>value, () => null);
    const page = organisationDiscoveryPage.safeParse(result?.data);
    if (signal.aborted || !result || result.error || !page.success ||
        page.data.length !== roles.size || new Set(page.data.map(row=>row.id)).size !== roles.size ||
        page.data.some(row=>!roles.has(row.id))) {
      res.status(503).json({error:"organisations_unavailable"}); return;
    }
    for (const org of page.data) {
      const role = roles.get(org.id);
      if (role) organisations.push({id:org.id,name:org.name,role});
    }
  }
  res.json({organisations});
}));
app.get("/v1/organisations/:id", guard(), wrap(async (req, res) => {
  const org=z.string().uuid().safeParse(req.params.id);
  if (!org.success) { res.status(400).json({error:"invalid_organisation_id"}); return; }
  const p=principal(req);
  const id=org.data.toLowerCase();
  const signal=AbortSignal.timeout(4_000);
  const result=await admin.rpc("identity_organisation_detail",{
    p_actor:p.uid,p_current:p.sessionId,p_organisation:id,
  }).abortSignal(signal).then(value=>value,()=>null);
  if (signal.aborted || !result || result.error) {
    res.status(503).json({error:"organisation_unavailable"}); return;
  }
  if (result.data===null) { res.status(404).json({error:"not_found"}); return; }
  const detail=organisationDetail.safeParse(result.data);
  if (!detail.success || detail.data.organisation.id!==id) {
    res.status(503).json({error:"organisation_unavailable"}); return;
  }
  res.json(detail.data);
}));
// Tenant mutation authorization is checked again inside the serialized RPC.
async function changeMembership(req: Request,res: Response,remove: boolean) {
  const ids=z.object({id:z.string().uuid(),userId:z.string().uuid()}).safeParse(req.params);
  const body=z.object({role:z.enum(["owner","admin","staff","customer"]),status:z.enum(["active","suspended"])}).strict().safeParse(req.body);
  if (!ids.success || (!remove && !body.success)) { res.status(400).json({error:"invalid_membership"});return; }
  const {data,error}=await admin.rpc("identity_change_membership",{
    p_actor:principal(req).uid,p_org:ids.data.id,p_target:ids.data.userId,
    p_role:!remove&&body.success?body.data.role:null,p_status:!remove&&body.success?body.data.status:null,p_remove:remove
  });
  if(error){res.status(error.code==="23514"?409:503).json({error:error.code==="23514"?"last_active_owner":"membership_change_failed"});return;}
  if(data==="ok"){res.status(204).end();return;}
  const status=data==="not_found"?404:data==="forbidden"?403:data==="invitation_pending"?409:400;
  res.status(status).json({error:data==="not_found"?"not_found":data==="forbidden"?"forbidden":data==="invitation_pending"?"invitation_pending":"invalid_membership"});
}
app.patch("/v1/organisations/:id/members/:userId",limiter,guard(),wrap((req,res)=>changeMembership(req,res,false)));
app.delete("/v1/organisations/:id/members/:userId",limiter,guard(),wrap((req,res)=>changeMembership(req,res,true)));
// Reads perform membership authorization and data selection in the same SQL statement.
app.get("/v1/organisations/:id/members",guard(),wrap(async(req,res)=>{
 const org=z.string().uuid().safeParse(req.params.id);
 const cursor=z.object({after:z.string().uuid().optional()}).strict().safeParse(req.query);
 if(!org.success||!cursor.success){res.status(400).json({error:"invalid_query"});return;}
 const after=cursor.data.after??null;
 const signal=AbortSignal.timeout(4_000);
 const p=principal(req);
 const result=await admin.rpc("identity_private_organisation_page",{
   p_actor:p.uid,p_current:p.sessionId,p_org:org.data,p_after:after,p_kind:"members",
 })
   .abortSignal(signal).then(value=>value,()=>null);
 const page=result && !signal.aborted && !result.error ? tenantMemberPage(result.data,after) : null;
 if(!page){res.status(503).json({error:"members_unavailable"});return;}
 if(page.kind==="denied"){res.status(404).json({error:"not_found"});return;}
 res.json(page.data);
}));
app.get("/v1/organisations/:id/invitations",guard(),wrap(async(req,res)=>{
 const org=z.string().uuid().safeParse(req.params.id);
 const cursor=z.object({after:z.string().uuid().optional()}).strict().safeParse(req.query);
 if(!org.success||!cursor.success){res.status(400).json({error:"invalid_query"});return;}
 const after=cursor.data.after??null;
 const signal=AbortSignal.timeout(4_000);
 const p=principal(req);
 const result=await admin.rpc("identity_private_organisation_page",{
   p_actor:p.uid,p_current:p.sessionId,p_org:org.data,p_after:after,p_kind:"invitations",
 })
   .abortSignal(signal).then(value=>value,()=>null);
 const page=result && !signal.aborted && !result.error ? tenantInvitationPage(result.data,after) : null;
 if(!page){res.status(503).json({error:"invitations_unavailable"});return;}
 if(page.kind==="denied"){res.status(404).json({error:"not_found"});return;}
 res.json(page.data);
}));
app.post("/v1/organisations/:id/invitations", limiter, guard(), wrap(async (req,res)=>{
  const org=z.string().uuid().safeParse(req.params.id);
  const input=z.object({email,role:z.enum(["admin","staff","customer"])}).strict().safeParse(req.body);
  if(!org.success||!input.success){res.status(400).json({error:"invalid_invitation"});return;}
  const invite=issueInvitation();
  const {data,error}=await admin.rpc("identity_issue_invitation",{p_actor:principal(req).uid,p_org:org.data,p_email:input.data.email,p_role:input.data.role,p_digest:invite.digest,p_expires:invite.expiresAt});
  if(error){res.status(503).json({error:"invitation_unavailable"});return;}
  if(typeof data!=="string"){res.status(404).json({error:"not_found"});return;}
  res.status(201).json({id:data,token:invite.token,expiresAt:invite.expiresAt});
}));
app.post("/v1/invitations/accept",limiter,guard(),wrap(async(req,res)=>{
  const input=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict().safeParse(req.body);
  if(!input.success){res.status(400).json({error:"invalid_invitation"});return;}
  const p=principal(req);
  if (!p.email) { res.status(403).json({error:"email_verification_required"});return; }
  const {data,error}=await admin.rpc("identity_accept_invitation",{p_actor:p.uid,p_email:p.email,p_digest:invitationDigest(input.data.token)});
  if(error){res.status(503).json({error:"invitation_unavailable"});return;}
  if(typeof data!=="string"){res.status(404).json({error:"invitation_not_available"});return;}
  res.json({organisation_id:data});
}));
app.delete("/v1/organisations/:id/invitations/:inviteId",limiter,guard(),wrap(async(req,res)=>{
  const ids=z.object({id:z.string().uuid(),inviteId:z.string().uuid()}).safeParse(req.params);
  if(!ids.success){res.status(400).json({error:"invalid_invitation"});return;}
  const {data,error}=await admin.rpc("identity_revoke_invitation",{p_actor:principal(req).uid,p_org:ids.data.id,p_invite:ids.data.inviteId});
  if(error){res.status(503).json({error:"invitation_unavailable"});return;}
  if(data!==true){res.status(404).json({error:"not_found"});return;}
  res.status(204).end();
}));
app.post("/v1/organisations/:id/clients",limiter,guard(),wrap(async(req,res)=>{
 const org=z.string().uuid().safeParse(req.params.id);
 const input=developerClientInput.safeParse(req.body);
 if(!org.success||!input.success){res.status(400).json({error:"invalid_client_metadata"});return;}
 const {data,error}=await admin.rpc("identity_register_client",{p_actor:principal(req).uid,p_org:org.data,p_name:input.data.name,p_type:input.data.client_type,p_redirects:input.data.redirect_uris});
 if(error){res.status(503).json({error:"client_registration_unavailable"});return;}
 if(typeof data!=="string"){res.status(404).json({error:"not_found"});return;}
 res.status(201).json({id:data,...input.data});
}));
app.get("/v1/organisations/:id/clients",guard(),wrap(async(req,res)=>{
 const org=z.string().uuid().safeParse(req.params.id);
 const cursor=z.object({after:z.string().uuid().optional()}).strict().safeParse(req.query);
 if(!org.success||!cursor.success){res.status(400).json({error:"invalid_query"});return;}
 const {data,error}=await admin.rpc("identity_list_clients",{p_actor:principal(req).uid,p_org:org.data,p_after:cursor.data.after??null});
 if(error){res.status(503).json({error:"clients_unavailable"});return;}
 if(!data){res.status(404).json({error:"not_found"});return;}
 res.json(data);
}));
app.delete("/v1/organisations/:id/clients/:clientId",limiter,guard(),wrap(async(req,res)=>{
 const ids=z.object({id:z.string().uuid(),clientId:z.string().uuid()}).safeParse(req.params);
 if(!ids.success){res.status(400).json({error:"invalid_client"});return;}
 const {data,error}=await admin.rpc("identity_revoke_client",{p_actor:principal(req).uid,p_org:ids.data.id,p_client:ids.data.clientId});
 if(error){res.status(503).json({error:"client_revocation_unavailable"});return;}
 if(data!==true){res.status(404).json({error:"not_found"});return;}
 res.status(204).end();
}));
// Service credentials are opaque API keys, NOT OAuth client credentials/JWTs.
// Their only granted scope is the dedicated service introspection endpoint.
app.post("/v1/organisations/:id/clients/:clientId/credentials",limiter,guard(),wrap(async(req,res)=>{
 const ids=z.object({id:z.string().uuid(),clientId:z.string().uuid()}).safeParse(req.params);
 const input=credentialIssueInput.safeParse(req.body);
 if(!ids.success||!input.success){res.status(400).json({error:"invalid_credential_request"});return;}
 const key=issueServiceKey(Date.now(),input.data.expires_in_days);
 const {data,error}=await admin.rpc("identity_issue_service_credential",{
  p_actor:principal(req).uid,p_org:ids.data.id,p_client:ids.data.clientId,
  p_name:input.data.name,p_digest:key.digest,p_hint:key.secret.slice(0,15),
  p_scopes:input.data.scopes,p_expires:key.expiresAt
 });
 if(error){res.status(error.code==="23514"?409:503).json({error:error.code==="23514"?"credential_limit_reached":"credential_issue_unavailable"});return;}
 if(typeof data!=="string"){res.status(404).json({error:"not_found_or_public_client"});return;}
 res.status(201).json({id:data,name:input.data.name,secret:key.secret,scopes:input.data.scopes,expires_at:key.expiresAt,one_time_display:true});
}));
app.get("/v1/organisations/:id/clients/:clientId/credentials",guard(),wrap(async(req,res)=>{
 const ids=z.object({id:z.string().uuid(),clientId:z.string().uuid()}).safeParse(req.params);
 const cursor=z.object({after:z.string().uuid().optional()}).strict().safeParse(req.query);
 if(!ids.success||!cursor.success){res.status(400).json({error:"invalid_query"});return;}
 const {data,error}=await admin.rpc("identity_list_service_credentials",{
  p_actor:principal(req).uid,p_org:ids.data.id,p_client:ids.data.clientId,p_after:cursor.data.after??null
 });
 if(error){res.status(503).json({error:"credentials_unavailable"});return;}
 if(!data){res.status(404).json({error:"not_found"});return;}
 res.json(data);
}));
app.delete("/v1/organisations/:id/clients/:clientId/credentials/:credentialId",limiter,guard(),wrap(async(req,res)=>{
 const ids=z.object({id:z.string().uuid(),clientId:z.string().uuid(),credentialId:z.string().uuid()}).safeParse(req.params);
 if(!ids.success){res.status(400).json({error:"invalid_credential"});return;}
 const {data,error}=await admin.rpc("identity_revoke_service_credential",{
  p_actor:principal(req).uid,p_org:ids.data.id,p_client:ids.data.clientId,p_credential:ids.data.credentialId
 });
 if(error){res.status(503).json({error:"credential_revocation_unavailable"});return;}
 if(data!==true){res.status(404).json({error:"not_found"});return;}
 res.status(204).end();
}));
app.post("/v1/service-credentials/introspect",limiter,wrap(async(req,res)=>{
 const header=req.header("authorization")??"";
 const match=/^Bearer (tai_sk_[0-9a-f]{64})$/.exec(header);
 if(!match){res.status(401).json({error:"invalid_service_credential"});return;}
 const {data,error}=await admin.rpc("identity_introspect_service_credential",{p_digest:digestServiceKey(match[1]!)});
 if(error){res.status(503).json({error:"credential_validation_unavailable"});return;}
 if(!data){res.status(401).json({error:"invalid_service_credential"});return;}
 if(config.IDENTITY_RATE_MODE==="shared"){
  const decision=await verifiedServiceQuota(config.IDENTITY_RATE_SECRET??"",data,sharedRateCheck);
  if(!decision){res.status(503).json({error:"rate_limit_unavailable"});return;}
  if(!decision.allowed){
   res.setHeader("Retry-After",String(Math.max(1,Math.min(900,decision.reset_epoch-Math.floor(Date.now()/1000)))));
   res.status(429).json({error:"too_many_requests"});return;
  }
 }
 res.json({active:true,...data});
}));
// Owner-only case inventory. The existing owner guard enforces verified email,
// an active session, AAL2 and a recent TOTP challenge. No recovery capabilities
// are issued; the output deliberately omits provider factor and session tokens.
// Reviewers need the same metadata to attest independently. Access requires a
// current global admin/owner role and freshly verified MFA, not tenant roles.
const loadRecoveryQueue = wrap(async(req,res)=>{
 const parsed=recoveryQueueQuery.safeParse(req.query);
 if(!parsed.success){res.status(400).json({error:"invalid_recovery_queue_query"});return;}
 const {after,limit}=parsed.data;
 const signal=AbortSignal.timeout(4_000);
 let query=admin.from("identity_mfa_recovery_cases")
   .select("case_id,user_id,case_version,requested_role,created_at")
   .eq("status","pending")
   .order("case_id",{ascending:true})
   .limit(limit+1);
 if(after)query=query.gt("case_id",after);
 const result=await query.abortSignal(signal).then(value=>value,()=>null);
 if(signal.aborted||!result||result.error||!Array.isArray(result.data)){
   res.status(503).json({error:"recovery_queue_unavailable"});return;
 }
 const page=readRecoveryQueueRows(result.data,after,limit);
 if(!page){res.status(503).json({error:"recovery_queue_invalid"});return;}
 res.json(page);
});
app.get("/admin/mfa-recovery/requests",guard("admin"),loadRecoveryQueue);
app.get("/owner/mfa-recovery/requests",guard("owner"),loadRecoveryQueue);
// An attestation records a privileged reviewer's assertion about independently
// held verification evidence. It is NOT an approval, unlock or factor reset.
// Guard enforces AAL2 + recent TOTP; database re-checks reviewer role, active
// session, self-review and one-review-per-reviewer under a case-row lock.
app.post("/admin/mfa-recovery/requests/:caseId/reviews",limiter,guard("admin"),wrap(async(req,res)=>{
 const caseId=z.string().uuid().safeParse(req.params.caseId);
 const input=recoveryReviewInput.safeParse(req.body);
 if(!caseId.success||!input.success){res.status(400).json({error:"invalid_recovery_review"});return;}
 const signal=AbortSignal.timeout(4_000);
 const opened=await admin.from("identity_mfa_recovery_cases")
   .select("user_id,status").eq("case_id",caseId.data).abortSignal(signal).maybeSingle()
   .then(value=>value,()=>null);
 if(signal.aborted||!opened||opened.error){res.status(503).json({error:"recovery_case_unavailable"});return;}
 const caseRow=opened.data;
 if(!caseRow||caseRow.status!=="pending"){res.status(404).json({error:"recovery_case_not_pending"});return;}
 const p=principal(req);
 if(!mayAttestRecoveryReview({
   reviewerId:p.uid,caseUserId:caseRow.user_id,reviewerRole:p.role,
   reviewerSession:p.sessionId,aal:p.aal,recentMfaAt:p.recentMfaAt
 })){res.status(403).json({error:"recovery_review_forbidden"});return;}
 const result=await admin.rpc("identity_record_mfa_recovery_review",{
   p_actor:p.uid,p_session:p.sessionId,p_case:caseId.data,
   p_outcome:input.data.outcome,p_method:input.data.method,
   p_evidence_sha256:input.data.evidence_reference_sha256
 }).abortSignal(signal).then(value=>value,()=>null);
 if(signal.aborted||!result||result.error){res.status(503).json({error:"recovery_review_unavailable"});return;}
 if(result.data!==true){res.status(409).json({error:"recovery_review_rejected"});return;}
 res.status(201).json({recorded:true,authorizationGranted:false,mfaChanged:false});
}));
// Summarize independent review *evidence only*. This endpoint never approves
// recovery or mutates an MFA factor. It rechecks CURRENT global roles of reviewers.
app.get("/admin/mfa-recovery/requests/:caseId/assessment",guard("admin"),wrap(async(req,res)=>{
 const caseId=assessmentCaseId.safeParse(req.params.caseId);
 if(!caseId.success){res.status(400).json({error:"invalid_recovery_case"});return;}
 const signal=AbortSignal.timeout(4_000);
 const caseResult=await admin.from("identity_mfa_recovery_cases")
   .select("user_id,requested_role,status").eq("case_id",caseId.data).abortSignal(signal)
   .maybeSingle().then(value=>value,()=>null);
 if(signal.aborted||!caseResult||caseResult.error){res.status(503).json({error:"recovery_case_unavailable"});return;}
 const caseRow=caseResult.data;
 if(!caseRow||caseRow.status!=="pending"){res.status(404).json({error:"recovery_case_not_pending"});return;}
 if(!z.string().uuid().safeParse(caseRow.user_id).success||!["customer","admin","owner"].includes(caseRow.requested_role)){
   res.status(503).json({error:"recovery_case_invalid"});return;
 }
 // Fetch one extra to fail closed on a truncated provider page.
 const reviewResult=await admin.from("identity_mfa_recovery_case_reviews")
   .select("reviewer_id,review_outcome").eq("case_id",caseId.data)
   .order("reviewer_id",{ascending:true}).limit(51).abortSignal(signal).then(value=>value,()=>null);
 const reviewRows=z.array(z.strictObject({reviewer_id:z.string().uuid(),
   review_outcome:z.enum(["identity_evidence_sighted","insufficient_evidence"])})).max(50).safeParse(reviewResult?.data);
 if(signal.aborted||!reviewResult||reviewResult.error||!reviewRows.success){
   res.status(503).json({error:"recovery_reviews_unavailable"});return;
 }
 const subjectAndReviewerIds=[...new Set([caseRow.user_id,...reviewRows.data.map(row=>row.reviewer_id)])];
 const roleResult=await admin.from("identity_global_roles")
   .select("user_id,role").in("user_id",subjectAndReviewerIds).limit(52)
   .abortSignal(signal).then(value=>value,()=>null);
 const reviewerRoles=roleResult?.data;
 if(signal.aborted||!roleResult||roleResult.error||!Array.isArray(reviewerRoles)||reviewerRoles.length>51){
   res.status(503).json({error:"recovery_roles_unavailable"});return;
 }
 try {
   const assessment=assessRecoveryEvidence(caseRow.user_id,caseRow.requested_role,reviewRows.data,reviewerRoles);
   res.json(assessment);
 } catch {
   res.status(503).json({error:"recovery_assessment_unavailable"});
 }
}));
// Reject-and-close only. The database independently verifies that another
// currently privileged reviewer previously recorded insufficient evidence.
// No factor, token, password, privilege or account session is modified.
app.post("/owner/mfa-recovery/requests/:caseId/reject",limiter,guard("owner"),wrap(async(req,res)=>{
 const caseId=recoveryRejectionCaseId.safeParse(req.params.caseId);
 const input=recoveryRejectionInput.safeParse(req.body);
 if(!caseId.success||!input.success){res.status(400).json({error:"invalid_recovery_rejection"});return;}
 const signal=AbortSignal.timeout(4_000);
 const opened=await admin.from("identity_mfa_recovery_cases")
   .select("user_id,status").eq("case_id",caseId.data).abortSignal(signal).maybeSingle()
   .then(value=>value,()=>null);
 if(signal.aborted||!opened||opened.error){res.status(503).json({error:"recovery_case_unavailable"});return;}
 const claimant=opened.data;
 if(!claimant||claimant.status!=="pending"){res.status(404).json({error:"recovery_case_not_pending"});return;}
 const p=principal(req);
 if(!mayRejectRecovery({
   actorId:p.uid,caseUserId:claimant.user_id,sessionId:p.sessionId,
   role:p.role,aal:p.aal,recentMfaAt:p.recentMfaAt,
 })){res.status(403).json({error:"recovery_rejection_forbidden"});return;}
 const result=await admin.rpc("identity_reject_mfa_recovery",{
   p_actor:p.uid,p_session:p.sessionId,p_case:caseId.data
 }).abortSignal(signal).then(value=>value,()=>null);
 if(signal.aborted||!result||result.error){res.status(503).json({error:"recovery_rejection_unavailable"});return;}
 if(result.data!==true){res.status(409).json({error:"recovery_rejection_ineligible"});return;}
 res.json({closed:true,decision:"rejected",authorizationGranted:false,mfaChanged:false});
}));
app.post("/owner/mfa-recovery/requests/:caseId/approve",limiter,guard("owner"),wrap(async(req,res)=>{
 const inputs=z.object({confirm:z.literal("APPROVE")}).strict().safeParse(req.body);
 const caseId=z.string().uuid().safeParse(req.params.caseId);
 if(!inputs.success||!caseId.success){res.status(400).json({error:"invalid_recovery_approval"});return;}
 const p=principal(req);
 const signal=AbortSignal.timeout(4_000);
 const result=await admin.rpc("identity_approve_mfa_recovery",{
   p_actor:p.uid,p_session:p.sessionId,p_case:caseId.data
 }).abortSignal(signal).then(value=>value,()=>null);
 if(signal.aborted||!result||result.error){res.status(503).json({error:"recovery_approval_unavailable"});return;}
 if(result.data!==true){res.status(409).json({error:"recovery_approval_ineligible"});return;}
 res.status(201).json({decision:"approved",mfaChanged:false,unlockAuthorized:false});
}));
app.get("/owner/mfa-recovery/requests/:caseId/reset-preview", limiter, guard("owner"), wrap(async (req, res) => {
  const caseId = assessmentCaseId.safeParse(req.params.caseId);
  if (!caseId.success) {
    res.status(400).json({error: "invalid_recovery_case"});
    return;
  }
  const actor = principal(req);
  const signal = AbortSignal.timeout(4_000);
  const result = await admin.rpc("identity_preview_mfa_recovery_reset", {
    p_actor: actor.uid, p_session: actor.sessionId, p_case: caseId.data,
  }).abortSignal(signal).then(value => value, () => null);
  if (signal.aborted || !result || result.error) {
    res.status(503).json({error: "recovery_reset_preview_unavailable"});
    return;
  }
  const claimant = result.data;
  if (claimant === null) {
    res.status(409).json({error: "recovery_reset_preview_ineligible"});
    return;
  }
  const subject = z.string().uuid().safeParse(claimant);
  if (!subject.success) {
    res.status(503).json({error: "recovery_reset_preview_unavailable"});
    return;
  }
  try {
    const preview = await loadRecoveryFactorPreview(
      config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, subject.data, signal,
    );
    res.json(preview);
  } catch {
    res.status(503).json({error: "recovery_reset_preview_unavailable"});
  }
}));
app.post("/owner/mfa-recovery/requests/:caseId/reset", limiter, guard("owner"), wrap(async (req, res) => {
  const caseId = assessmentCaseId.safeParse(req.params.caseId);
  const input = z.object({ confirm: z.literal("RESET_TOTP") }).strict().safeParse(req.body);
  if (!caseId.success || !input.success) {
    res.status(400).json({ error: "invalid_recovery_reset" });
    return;
  }
  const actor = principal(req);
  const signal=AbortSignal.timeout(4_000);
  const result = await admin.rpc("identity_execute_mfa_recovery_reset", {
    p_actor: actor.uid, p_session: actor.sessionId, p_case: caseId.data,
  }).abortSignal(signal).then(value=>value,()=>null);
  if (signal.aborted || !result || result.error || typeof result.data !== "boolean") {
    res.status(503).json({ error: "recovery_reset_unconfirmed" });
    return;
  }
  if (!result.data) {
    res.status(409).json({ error: "recovery_reset_ineligible" });
    return;
  }
  res.json({ resetRecorded: true, sessionsRevokedAtReset: true });
}));
// Exact, privacy-minimized support lookup; the database rechecks owner and
// session and requires its audit write before releasing the customer UUID.
if (config.IDENTITY_OWNER_CUSTOMER_LOOKUP) {
  app.post("/owner/customers/lookup", limiter, guard("owner"), wrap(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const selector = z.union([
      z.strictObject({customer_id: z.string().uuid()}),
      z.strictObject({email: z.string().trim().max(254).email().transform(email => email.toLowerCase())}),
    ]).safeParse(req.body);
    if (!selector.success) { res.status(400).json({error:"invalid_customer_lookup"}); return; }
    const actor = principal(req);
    const result = await admin.rpc("identity_owner_lookup_customer", {
      p_actor: actor.uid, p_session: actor.sessionId,
      p_customer: "customer_id" in selector.data ? selector.data.customer_id : null,
      p_email: "email" in selector.data ? selector.data.email : null,
    }).abortSignal(AbortSignal.timeout(4000)).then(x => x, () => null);
    if (!result || result.error) { res.status(503).json({error:"customer_lookup_unavailable"}); return; }
    if (result.data === null) { res.status(404).json({error:"customer_lookup_not_confirmed"}); return; }
    const customer = z.string().uuid().safeParse(result.data);
    if (!customer.success || customer.data === actor.uid ||
        ("customer_id" in selector.data && customer.data.toLowerCase() !== selector.data.customer_id.toLowerCase())) {
      res.status(503).json({error:"customer_lookup_unavailable"}); return;
    }
    res.json({customer_id:customer.data});
  }));
}

if (config.IDENTITY_OWNER_CUSTOMER_SUSPENSION) {
  const outcome = z.discriminatedUnion("state", [
    z.strictObject({state:z.literal("suspended"),suspension_id:z.string().uuid()}),
    z.strictObject({state:z.literal("restored")}),
    z.strictObject({state:z.literal("not_suspended_by_workflow")}),
    z.strictObject({state:z.literal("restricted_by_provider_or_conflict")}),
  ]);
  const action = z.discriminatedUnion("action", [
    z.strictObject({action:z.literal("suspend"),confirmation:z.literal("SUSPEND_CUSTOMER")}),
    z.strictObject({action:z.literal("restore"),confirmation:z.literal("RESTORE_CUSTOMER"),suspension_id:z.string().uuid()}),
  ]);
  const handler = (isMutation: boolean) => wrap(async (req,res) => {
    const subject = z.string().uuid().safeParse(req.params.id);
    const request = isMutation ? action.safeParse(req.body) : null;
    if (!subject.success || (request && !request.success)) {
      res.status(400).json({error:"invalid_customer_suspension_request"}); return;
    }
    const actor = principal(req);
    const change = request?.success ? request.data : null;
    const result = await admin.rpc("identity_owner_customer_suspension", {
      p_actor:actor.uid,p_session:actor.sessionId,p_customer:subject.data,
      p_action:change?.action ?? "inspect",p_suspension_id:change?.action==="restore" ? change.suspension_id : null,
    }).abortSignal(AbortSignal.timeout(4000)).then(value=>value,()=>null);
    if (!result) { res.status(503).json({error:"customer_suspension_unavailable"}); return; }
    const {data,error} = result;
    if (!error && data===null) { res.status(isMutation?409:404).json({error:"customer_suspension_not_confirmed"}); return; }
    const confirmed = outcome.safeParse(data);
    if (error || !confirmed.success ||
        (change?.action==="suspend" && confirmed.data.state!=="suspended") ||
        (change?.action==="restore" && confirmed.data.state!=="restored") ||
        (!change && confirmed.data.state==="restored")) {
      res.status(503).json({error:"customer_suspension_unavailable"}); return;
    }
    res.json(confirmed.data);
  });
  app.get("/owner/customers/:id/suspension",limiter,guard("owner"),handler(false));
  app.post("/owner/customers/:id/suspension",limiter,guard("owner"),handler(true));
}

app.delete("/owner/customers/:id/sessions", limiter, guard("owner"), wrap(async (req, res) => {
  const subject = z.string().uuid().safeParse(req.params.id);
  if (!subject.success) {
    res.status(400).json({ error: "invalid_customer_id" });
    return;
  }
  const actor = principal(req);
  const { data, error } = await admin.rpc("identity_owner_revoke_customer_sessions", {
    p_actor: actor.uid,
    p_session: actor.sessionId,
    p_subject: subject.data,
  });
  if (error || typeof data !== "boolean") {
    res.status(503).json({ error: "session_revocation_unavailable" });
    return;
  }
  if (!data) {
    res.status(404).json({ error: "customer_sessions_unavailable" });
    return;
  }
  res.status(204).end();
}));

app.post("/owner/customers/:id/password-recovery", limiter, guard("owner"), wrap(async (req, res) => {
  if (!config.IDENTITY_OWNER_EMAIL_RECOVERY) {
    res.status(503).json({ error: "assisted_recovery_not_configured" });
    return;
  }
  const subject = z.string().uuid().safeParse(req.params.id);
  const input = z.object({ captchaToken }).strict().safeParse(req.body ?? {});
  if (!subject.success || !input.success) {
    res.status(400).json({ error: "invalid_recovery_request" });
    return;
  }
  const actor = principal(req);
  const { data, error } = await admin.rpc("identity_authorize_customer_password_recovery", {
    p_actor: actor.uid,
    p_session: actor.sessionId,
    p_subject: subject.data,
  }).abortSignal(AbortSignal.timeout(4_000));
  const contact = email.safeParse(data);
  if (error || (data !== null && !contact.success)) {
    res.status(503).json({ error: "recovery_authorization_unavailable" });
    return;
  }
  if (!contact.success) {
    res.status(404).json({ error: "customer_recovery_unavailable" });
    return;
  }
  if (!await permitAccountAttempt(req, res, "email-delivery", contact.data)) return;
  const { error: deliveryError } = await publicAuthClient(boundedAuthProviderFetch()).auth.resetPasswordForEmail(contact.data, {
    redirectTo: new URL("/reset/assisted", config.APP_URL).href,
    captchaToken: input.data.captchaToken,
  });
  if (deliveryError) {
    res.status(deliveryError.status === 429 ? 429 : 503).json({ error: "recovery_delivery_unavailable" });
    return;
  }
  res.status(202).json(neutral);
}));

if (config.IDENTITY_OWNER_SIGNUP_WAITLIST_REVIEW) {
  app.get("/owner/signup-waitlist", limiter, guard("owner"), wrap(async (req, res) => {
    const timestamp = z.string().datetime({offset:true});
    const query = z.strictObject({
      limit: z.string().regex(/^[0-9]{1,2}$/).optional(),
      after_time: timestamp.optional(),
      after_id: z.string().uuid().optional(),
    }).safeParse(req.query);
    if (!query.success) { res.status(400).json({error:"invalid_waitlist_page"}); return; }
    const size = Number(query.data.limit ?? 20);
    if (size < 1 || size > 25 || Boolean(query.data.after_time) !== Boolean(query.data.after_id)) {
      res.status(400).json({error:"invalid_waitlist_page"}); return;
    }
    const actor = principal(req);
    const result = await admin.rpc("identity_owner_signup_waitlist_page", {
      p_actor: actor.uid, p_session: actor.sessionId, p_limit: size,
      p_after_time: query.data.after_time ?? null, p_after_id: query.data.after_id ?? null,
    }).abortSignal(AbortSignal.timeout(4000)).then(value=>value,()=>null);
    if (!result || result.error) { res.status(503).json({error:"waitlist_review_unavailable"}); return; }
    const rows = z.array(z.strictObject({
      request_id: z.string().uuid(), email,
      requested_at: timestamp, expires_at: timestamp,
    })).max(size).safeParse(result.data);
    if (!rows.success) { res.status(503).json({error:"waitlist_review_unavailable"}); return; }
    const last = rows.data.length === size ? rows.data.at(-1) : undefined;
    res.json({requests:rows.data,next:last ? {after_id:last.request_id,after_time:last.requested_at} : null});
  }));
}
if (config.IDENTITY_OWNER_SIGNUP_WAITLIST_REVIEW && config.IDENTITY_OWNER_SIGNUP_WAITLIST_DECISION) {
  app.post("/owner/signup-waitlist/:id/decision", limiter, guard("owner"), wrap(async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    const action = z.discriminatedUnion("decision", [
      z.strictObject({decision:z.literal("approve"),confirmation:z.literal("APPROVE_24_HOURS")}),
      z.strictObject({decision:z.literal("decline"),confirmation:z.literal("DECLINE")}),
    ]).safeParse(req.body);
    if (!id.success || !action.success) { res.status(400).json({error:"invalid_waitlist_decision"}); return; }
    const actor=principal(req);
    const expected=action.data.decision==="approve" ? "approved" : "declined";
    const result=await admin.rpc("identity_owner_decide_signup_waitlist", {
      p_actor:actor.uid,p_session:actor.sessionId,p_request:id.data,p_decision:action.data.decision,
    }).abortSignal(AbortSignal.timeout(4000)).then(value=>value,()=>null);
    if (!result || result.error) { res.status(503).json({error:"waitlist_decision_unavailable"}); return; }
    if (result.data===null) { res.status(409).json({error:"waitlist_decision_not_confirmed"}); return; }
    if (result.data!==expected) { res.status(503).json({error:"waitlist_decision_unavailable"}); return; }
    res.json({decision:expected});
  }));
}
if (config.IDENTITY_CUSTOMER_SUPPORT_VIEW) {
  app.post("/account/support-view", limiter, guard(), wrap(async (req,res) => {
    if (!z.strictObject({confirmation:z.literal("ALLOW_READ_ONLY_SUPPORT")}).safeParse(req.body).success) {
      res.status(400).json({error:"invalid_support_consent"}); return;
    }
    const p = principal(req);
    const result = await admin.rpc("identity_open_customer_support_view",{
      p_customer:p.uid,p_session:p.sessionId,
    }).abortSignal(AbortSignal.timeout(4000));
    if (result.error) { res.status(503).json({error:"support_view_unavailable"}); return; }
    if (result.data === null) { res.status(404).json({error:"support_view_unavailable"}); return; }
    const value = z.object({grant_id:z.string().uuid(),expires_at:z.iso.datetime({offset:true})}).safeParse(result.data);
    if (!value.success) { res.status(503).json({error:"support_view_unavailable"}); return; }
    res.status(201).json(value.data);
  }));
  app.delete("/account/support-view", limiter, guard(), wrap(async (req,res) => {
    const p = principal(req);
    const result = await admin.rpc("identity_revoke_customer_support_view",{
      p_customer:p.uid,p_session:p.sessionId,
    }).abortSignal(AbortSignal.timeout(4000));
    if (result.error || result.data !== true) { res.status(503).json({error:"support_view_unavailable"}); return; }
    res.status(204).end();
  }));
  app.post("/owner/support-view/read", limiter, guard("owner"), wrap(async (req,res) => {
    const input = z.strictObject({grant_id:z.string().uuid()}).safeParse(req.body);
    if (!input.success) { res.status(400).json({error:"invalid_support_reference"}); return; }
    const p = principal(req);
    const result = await admin.rpc("identity_read_customer_support_view",{
      p_owner:p.uid,p_session:p.sessionId,p_grant:input.data.grant_id,
    }).abortSignal(AbortSignal.timeout(4000));
    if (result.error) { res.status(503).json({error:"support_view_unavailable"}); return; }
    if (result.data === null) { res.status(404).json({error:"support_view_unavailable"}); return; }
    const view = z.strictObject({email_verified:z.literal(true),authenticator_configured:z.boolean()}).safeParse(result.data);
    if (!view.success) { res.status(503).json({error:"support_view_unavailable"}); return; }
    res.json(view.data);
  }));
}
app.get("/owner/ping", guard("owner"), (_req, res) => res.json({ ok: true }));
app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (_err instanceof BrowserOriginDenied) {
    res.status(403).json({ error: "origin_not_allowed" });
    return;
  }
  if (_err instanceof AuditUnavailableError) {
    res.status(503).json({ error: "audit_unavailable", operationOutcome: "unconfirmed" });
    return;
  }
  res.status(500).json({ error: "internal_error" });
});
if (process.env.NODE_ENV !== "test") initializeStripeBilling(process.env.STRIPE_SECRET_KEY);
if (process.env.NODE_ENV !== "test") initializeAccountLifecycle();
if (process.env.NODE_ENV !== "test") app.listen(config.PORT, () => console.info(`Identity API listening on ${config.PORT}`));
