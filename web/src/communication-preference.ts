export function readOptionalEmailPreference(data: unknown): boolean | null {
  if (typeof data !== "object" || data === null || !("optional_email_updates" in data)) return null;
  return typeof data.optional_email_updates === "boolean" ? data.optional_email_updates : null;
}

/** Only the preference endpoint's completed response confirms saved state. */
export function confirmedOptionalEmailPreference(status: number | undefined, data: unknown): boolean | null {
  if (status !== 200 || typeof data !== "object" || data === null || Array.isArray(data) ||
      !Object.hasOwn(data, "optional_email_updates") || Object.keys(data).length !== 1) return null;
  return readOptionalEmailPreference(data);
}
