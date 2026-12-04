import type { SupabaseClient } from "@supabase/supabase-js";

const unavailable = "Verification is temporarily unavailable. Try again later.";

export async function verifyEmailSignInCode(
  auth: Pick<SupabaseClient["auth"], "verifyOtp">,
  email: string,
  code: string,
): Promise<string | null> {
  try {
    const { data, error } = await auth.verifyOtp({ email, token: code.trim(), type: "email" });
    if (!error) return data.session?.access_token ? null : unavailable;
    if (error.status === 429) return "Too many verification attempts. Try again later.";
    if (typeof error.status === "number" && error.status >= 400 && error.status < 500) {
      // Account and code rejection details are intentionally not shown.
      return "Invalid or expired code. Request another email.";
    }
    return unavailable;
  } catch {
    return unavailable;
  }
}
