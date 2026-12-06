import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { boundedAuthProviderFetch } from "./auth-provider-fetch.js";
import { config } from "./config.js";
import { checkedSessionInventory } from "./checked-session-inventory.js";
import { verifiedContact } from "./verified-contact.js";
import { authenticatedIdentityTokenAudience, authenticatedPermanentIdentity, authenticatedSessionId, authenticatedSessionAssurance } from "./session-id.js";
import type { Request, RequestHandler } from "express";
import { admin, publicAuthClient } from "./supabase.js";
import { checkAccess, type Role } from "./authz.js";
import { customerSmsAssurance, latestVerifiedTotpTimestamp, verifiedRecoveryCode } from "./mfa.js";

export type Principal = { sessionId: string; uid: string; email: string; contact: { email: string } | { phone: string }; role: Role; token: string; aal: string; recentMfaAt?: number; totpFactorId?: string; smsFactorId?: string };
export type AuthRequest = Request & { principal?: Principal };
export function guard(required: Role = "customer", allowMfaPending = false): RequestHandler {
  return async (req: AuthRequest, res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.header("authorization") ?? "");
    if (!match) { res.status(401).json({ error: "unauthenticated" }); return; }
    const token = match[1]!;
    try {
      const authClient = publicAuthClient(boundedAuthProviderFetch());
      const { data: userData, error: authError } = await authClient.auth.getUser(token);
      if (authError?.status === 429) {
        res.status(429).json({ error: "too_many_requests" }); return;
      }
      if (isAuthRetryableFetchError(authError) || (authError && (authError.status ?? 0) >= 500)) {
        res.status(503).json({ error: "authentication_unavailable" }); return;
      }
      if (authError || !userData.user) { res.status(401).json({ error: "unauthenticated" }); return; }
      const user = userData.user;
      if (!authenticatedIdentityTokenAudience(token, user.id)) { res.status(403).json({ error: "oauth_client_token_forbidden" }); return; }
      if (!authenticatedPermanentIdentity(token, user.id, user.is_anonymous)) {
        res.status(403).json({ error: "verified_account_session_required" }); return;
      }
      const sessionId = authenticatedSessionId(token,user.id);
      if (!sessionId) { res.status(401).json({error:"invalid_session"}); return; }
      const decision = await checkedSessionInventory(user.id,sessionId);
      if (decision === "unavailable") { res.status(503).json({error:"session_validation_unavailable"}); return; }
      if (decision !== "active") { res.status(401).json({error:decision === "expired" ? "session_expired" : decision === "restricted" ? "session_limit_reached" : "session_revoked"}); return; }
      const { data: roleRow, error: roleError } = await admin.from("identity_global_roles").select("role")
        .eq("user_id", user.id).abortSignal(AbortSignal.timeout(4_000)).maybeSingle();
      if (roleError || (roleRow && !["owner","admin"].includes(roleRow.role))) {
        res.status(503).json({ error: "authorization_unavailable" }); return;
      }
      const role: Role = (roleRow?.role as Role | undefined) ?? "customer";
      const contact = verifiedContact(user, config.IDENTITY_ALLOW_PHONE_ONLY && role === "customer");
      if (!contact) { res.status(403).json({ error: "email_verification_required" }); return; }
      // Supabase Auth already verified this bearer with getUser(token), and
      // Identity validated its active session above. Use only that validated
      // token's issuer-signed MFA claims, never untrusted client input.
      const assurance = authenticatedSessionAssurance(token, user.id);
      if (!assurance) { res.status(401).json({ error: "invalid_assurance" }); return; }
      const factor = user.factors?.find(f => f.factor_type === "totp" && f.status === "verified");
      const phone = user.factors?.find(f => f.factor_type === "phone" && f.status === "verified");
      const smsFactorId = role === "customer" && !factor && config.IDENTITY_CUSTOMER_SMS_MFA ? phone?.id : undefined;
      if (role === "customer" && phone && !factor && !smsFactorId) {
        res.status(403).json({ error: "phone_mfa_unavailable" }); return;
      }
      const latestTotp = latestVerifiedTotpTimestamp(assurance.methods);
      let aal = role === "customer" && phone ? customerSmsAssurance(assurance, Boolean(factor)) : assurance.aal;
      if (role === "customer" && assurance.aal === "aal2" && !latestTotp && verifiedRecoveryCode(assurance.methods)) {
        const recoveryFactor = user.factors?.some(f => (f.factor_type as string) === "recovery_code" && f.status === "verified");
        aal = factor && recoveryFactor && config.IDENTITY_CUSTOMER_RECOVERY_CODES ? "aal2" : "aal1";
      }
      // The AAL comes from validated Supabase Auth (not an unverified JWT decode).
      if (!allowMfaPending || required !== "customer") {
        const decision = checkAccess({ role, required, emailConfirmed: true, aal, mfaEnrolled: Boolean(factor || smsFactorId),
          // Use the time of the trusted Supabase MFA event, not the JWT issue time.
          recentMfaAt: latestTotp });
        if (!decision.ok) { res.status(decision.status).json({ error: decision.code }); return; }
      }
      if (required !== "customer" && config.IDENTITY_PRIVILEGED_NETWORKS &&
          !config.IDENTITY_PRIVILEGED_NETWORKS(req.ip)) {
        res.status(403).json({error:"privileged_network_required"}); return;
      }
      req.principal = { sessionId, uid: user.id, email: "email" in contact ? contact.email : "", contact, role, token, aal, recentMfaAt: latestTotp, totpFactorId: factor?.id, smsFactorId };
      next();
    } catch (error) { next(error); }
  };
}
