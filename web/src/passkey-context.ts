import { captchaFields, type RequestIdentityCaptcha } from "./captcha.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sameClientSession, type ClientSessionSnapshot } from "./session-continuity.ts";

type BrowserPasskeyContext = {
  origin: string;
  isSecureContext: boolean;
  hasPublicKeyCredential: boolean;
  hasCredentialCreate: boolean;
  hasCredentialGet: boolean;
};

/** The caller must opt in to exactly one origin; never assume the current host. */
export function passkeyBrowserEnabled(allowedOrigin: string | undefined, context: BrowserPasskeyContext): boolean {
  if (!allowedOrigin || !context.isSecureContext || !context.hasPublicKeyCredential ||
      !context.hasCredentialCreate || !context.hasCredentialGet || allowedOrigin !== context.origin) return false;
  if (!URL.canParse(allowedOrigin)) return false;
  const url = new URL(allowedOrigin);
  return url.origin === allowedOrigin && !url.hostname.includes("*") && (
    url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost")
  );
}

type EnrollmentAuth = Pick<SupabaseClient["auth"], "getSession" | "registerPasskey">;
type EnrollmentOutcome = "added" | "cancelled" | "busy" | "session-changed" | "unconfirmed" | "unavailable";

/** This is presentation continuity only; Supabase verifies and binds enrollment. */
export function createPasskeyEnrollment(auth: EnrollmentAuth) {
  let inProgress = false;
  return async (
    expected: ClientSessionSnapshot,
    signal: AbortSignal,
    isCurrent: () => boolean,
  ): Promise<EnrollmentOutcome> => {
    if (inProgress) return "busy";
    inProgress = true;
    try {
      if (!isCurrent()) return "session-changed";
      if (signal.aborted) return "cancelled";
      const before = await auth.getSession();
      if (!isCurrent() || before.error || !sameClientSession(expected, before.data.session)) return "session-changed";
      if (signal.aborted) return "cancelled";
      const registered = await auth.registerPasskey({ options: { signal } });
      if (!isCurrent()) return "session-changed";
      if (signal.aborted) return registered.data?.id ? "unconfirmed" : "cancelled";
      const after = await auth.getSession();
      if (!isCurrent() || after.error || !sameClientSession(expected, after.data.session)) return "session-changed";
      if (signal.aborted) return registered.data?.id ? "unconfirmed" : "cancelled";
      if (registered.error || typeof registered.data?.id !== "string" || !registered.data.id) return "unavailable";
      return "added";
    } catch {
      return !isCurrent() ? "session-changed" : signal.aborted ? "cancelled" : "unavailable";
    } finally {
      inProgress = false;
    }
  };
}

type PasskeySignInAuth = Pick<SupabaseClient["auth"], "getSession" | "signInWithPasskey">;
/** Use the existing provider/browser ceremony. No second token store or manual session installation. */
export async function signInWithConfiguredPasskey(auth: PasskeySignInAuth, signal: AbortSignal, requestCaptcha?: RequestIdentityCaptcha) {
  try {
    if (signal.aborted) return "cancelled";
    const proof = requestCaptcha ? await captchaFields(requestCaptcha, "passkey") : {};
    const before = await auth.getSession();
    if (signal.aborted) return "cancelled";
    if (before.error || before.data.session) return "unavailable";
    const result = await auth.signInWithPasskey({ options: { signal, ...proof } });
    if (!result.error && result.data?.session?.user.id) return "signed-in";
    if (signal.aborted) return "cancelled";
    return result.error && "status" in result.error && result.error.status === 429 ? "try-later" : "unavailable";
  } catch {
    return signal.aborted ? "cancelled" : "unavailable";
  }
}
