/** Shared client-side ergonomics. The server/Auth provider remains authoritative. */
export function validateNewPassword(password: string, confirmation: string): string | null {
  if (password.length < 12) return "Use at least 12 characters.";
  // Match the provider's password byte limit; never trim or truncate it.
  if (new TextEncoder().encode(password).byteLength > 72) return "Use at most 72 UTF-8 bytes. Some characters count as more than one byte.";
  if (password !== confirmation) return "Passwords do not match";
  return null;
}

export function validateRegistration(email: string, password: string, confirmation: string): string | null {
  const address=email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.length>254) return "Enter a valid email";
  return validateNewPassword(password, confirmation);
}
