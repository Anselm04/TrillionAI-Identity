export type SupabaseKeyRole = "public" | "privileged" | "unknown";

/** Recognizable key purpose, not signature verification or project binding. */
export function supabaseKeyRole(input:string): SupabaseKeyRole {
  const value = input.trim();
  if (value.startsWith("sb_secret_")) return "privileged";
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return "public";
  const parts = value.split(".");
  const payload = parts[1];
  if (parts.length !== 3 || !payload || payload.length > 8_192 ||
      !parts.every(part=>/^[A-Za-z0-9_-]+$/.test(part))) return "unknown";
  try {
    const role = JSON.parse(Buffer.from(payload,"base64url").toString("utf8"))?.role;
    if (role === "service_role" || role === "supabase_admin") return "privileged";
    if (role === "anon") return "public";
  } catch { /* The provider remains responsible for validation. */ }
  return "unknown";
}
