export type CaptchaAction =
  | "sign-in" | "sign-up" | "resend-verification" | "password-recovery"
  | "email-code" | "email-link" | "sms-code" | "saml" | "passkey"
  | "change-password" | "delete-account";

export type RequestIdentityCaptcha = (action: CaptchaAction) => Promise<string>;

/** Request a new proof for each submission. The host only receives the action. */
export async function captchaFields(
  request: RequestIdentityCaptcha | undefined,
  action: CaptchaAction,
): Promise<{ captchaToken?: string }> {
  if (!request) return {};
  try {
    const token = await request(action);
    if (typeof token === "string" && token.length > 0 && token.length <= 8192 && !/\s/.test(token)) {
      return { captchaToken: token };
    }
  } catch {
    // Do not display host or provider diagnostics that could include the proof.
  }
  throw Error("Unable to complete the security challenge. Try again.");
}
