import type { SupabaseClient } from "@supabase/supabase-js";

const unavailable = "Verification is temporarily unavailable. Try again later.";
const rejected = "Invalid or expired code. Request another email.";
const inFlight = new Set<string>();

export async function verifyEmailSignInCode(
  auth: Pick<SupabaseClient["auth"], "verifyOtp">,
  email: string,
  code: string,
): Promise<string | null> {
  const address = email.trim().toLowerCase();
  const token = code.trim();
  if (!/^[0-9]{6,10}$/.test(token)) return rejected;
  if (inFlight.has(address)) return "Email code verification is already in progress.";
  inFlight.add(address);
  try {
    const { data, error } = await auth.verifyOtp({ email: address, token, type: "email" });
    if (!error) return data.session?.access_token ? null : unavailable;
    if (error.status === 429) return "Too many verification attempts. Try again later.";
    if (typeof error.status === "number" && error.status >= 400 && error.status < 500) {
      // Account and code rejection details are intentionally not shown.
      return rejected;
    }
    return unavailable;
  } catch {
    return unavailable;
  } finally {
    inFlight.delete(address);
  }
}
