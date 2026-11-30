import type { User } from "@supabase/supabase-js";

export function verifiedContact(
  user: Pick<User, "email" | "email_confirmed_at" | "phone" | "phone_confirmed_at">,
  allowPhoneOnly: boolean,
): { email: string } | { phone: string } | null {
  if (user.email) return user.email_confirmed_at ? { email: user.email } : null;
  if (allowPhoneOnly && user.phone && user.phone_confirmed_at) return { phone: user.phone };
  return null;
}
