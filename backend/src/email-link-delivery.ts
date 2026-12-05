/** Provider delivery is deliberately not reported with account-dependent detail. */
export async function deliverEmailSignInLink(
  config: { providerUrl: string; publishableKey: string; appUrl: string },
  input: { email: string; codeChallenge: string; captchaToken?: string },
  request: typeof fetch = fetch,
): Promise<void> {
  const target = new URL("auth/v1/otp", config.providerUrl.replace(/\/+$/, "") + "/");
  target.searchParams.set("redirect_to", new URL("/sign-in/link", config.appUrl).href);
  try {
    const response = await request(target, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.publishableKey, Authorization: `Bearer ${config.publishableKey}` },
      body: JSON.stringify({ email: input.email, create_user: false, code_challenge: input.codeChallenge,
        code_challenge_method: "s256",
        gotrue_meta_security: input.captchaToken ? { captcha_token: input.captchaToken } : undefined }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    await response.body?.cancel();
  } catch {
    // As with numeric OTP, the public delivery result never reports provider errors or recipient eligibility.
  }
}
