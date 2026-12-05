export function readOptionalEmailPreference(data: unknown): boolean | null {
  if (typeof data !== "object" || data === null || !("optional_email_updates" in data)) return null;
  return typeof data.optional_email_updates === "boolean" ? data.optional_email_updates : null;
}
