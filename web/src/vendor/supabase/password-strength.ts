// Adapted from Supabase Studio's lazy-loaded zxcvbn feedback. See NOTICE.md.
const labels = ["Very weak", "Weak", "Fair", "Strong", "Very strong"] as const;

export async function estimatePasswordStrength(password: string) {
  if (password.length === 0 || password.length > 128) return null;
  const { default: estimate } = await import("zxcvbn");
  const { score } = estimate(password);
  return { score, label: labels[score] };
}
