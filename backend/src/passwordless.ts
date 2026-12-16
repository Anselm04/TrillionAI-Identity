/** Passwordless email policy. Uses the existing Supabase Auth provider.
 * Sign-in never creates an account. Registration is a separate helper and
 * still refuses client-supplied role claims.
 * Provider delivery errors must not reveal whether an email is registered.
 */

/** Reject malformed or credential-bearing callback URLs before contacting Auth.
 * A callback must be server-owned; never pass a URL supplied in a request body.
 */
export function passwordlessRequestOptions(redirectUrl: string) {
  const callback = new URL(redirectUrl);
  const local = callback.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(callback.hostname);
  if ((!local && callback.protocol !== "https:") ||
      callback.username || callback.password || callback.hash ||
      callback.search || !callback.hostname) {
    throw new Error("Invalid passwordless callback URL");
  }
  return {
    shouldCreateUser: false,
    emailRedirectTo: callback.href,
  } as const;
}

/** Registration OTP may create a customer. It reuses the sign-in callback checks
 * and never forwards a role, owner flag, or metadata map.
 */
export function passwordlessRegistrationOptions(redirectUrl: string) {
  const options = passwordlessRequestOptions(redirectUrl);
  return { shouldCreateUser: true, emailRedirectTo: options.emailRedirectTo } as const;
}

const privilegedSignupClaims = ["role", "isOwner", "is_owner", "app_metadata", "aal", "owner", "user_metadata", "data"] as const;

/** Client registration bodies cannot appoint an owner or any other privilege. */
export function passwordlessRegistrationClaimsRejected(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  return privilegedSignupClaims.some(key => Object.prototype.hasOwnProperty.call(body, key));
}

/** Address-specific provider outcomes must not change the resend reply. */
export function verificationResendIsNeutral(code: string | undefined): boolean {
  return code === "user_not_found" || code === "email_not_found" ||
    code === "email_already_confirmed" || code === "over_email_send_rate_limit";
}

/** Account-specific provider registration outcomes must not identify an existing login. */
export function registrationReplyIsNeutral(code: string | undefined): boolean {
  return code === "user_already_exists" || code === "over_email_send_rate_limit";
}

/** OTP registration stays neutral for the same duplicates, including provider aliases. */
export function passwordlessRegistrationReplyIsNeutral(code: string | undefined): boolean {
  return registrationReplyIsNeutral(code) || code === "email_exists" ||
    code === "user_already_registered";
}

/** Recipient-specific recovery outcomes keep the same public acknowledgement. */
export function passwordRecoveryRequestIsNeutral(code: string | undefined): boolean {
  return code === "user_not_found" || code === "email_not_found" ||
    code === "over_email_send_rate_limit";
}
