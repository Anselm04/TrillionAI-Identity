/** AAM/AMR data is provider-controlled, but may use detailed or RFC8176 string records.
 * Only a timestamped TOTP event proves a *recent* verified TOTP step-up.
 */
export function latestVerifiedTotpTimestamp(methods: unknown): number | undefined {
  if (!Array.isArray(methods)) return undefined;
  let latest = 0;
  for (const method of methods) {
    if (typeof method !== "object" || method === null) continue;
    const candidate = method as Record<string, unknown>;
    if (candidate.method !== "totp" && candidate.method !== "mfa/totp") continue;
    if (typeof candidate.timestamp !== "number" || !Number.isSafeInteger(candidate.timestamp)) continue;
    if (candidate.timestamp > latest) latest = candidate.timestamp;
  }
  return latest > 0 ? latest : undefined;
}

/** Keep an existing authenticator requirement when SMS is also enrolled. */
export function customerSmsAssurance(
  assurance: { aal: "aal1" | "aal2"; methods: unknown[] }, requiresTotp: boolean,
): "aal1" | "aal2" {
  if (assurance.aal !== "aal2") return "aal1";
  const now = Math.floor(Date.now() / 1000);
  if (requiresTotp) {
    const verifiedAt = latestVerifiedTotpTimestamp(assurance.methods);
    return verifiedAt && verifiedAt <= now ? "aal2" : "aal1";
  }
  return assurance.methods.some(method => {
    if (!method || typeof method !== "object") return false;
    const record = method as Record<string, unknown>;
    return record.method === "mfa/phone" && typeof record.timestamp === "number" &&
      Number.isSafeInteger(record.timestamp) && record.timestamp > 0 && record.timestamp <= now;
  }) ? "aal2" : "aal1";
}

export function verifiedRecoveryCode(methods: unknown[]): boolean {
  const now = Math.floor(Date.now() / 1000);
  return methods.some(method => {
    if (!method || typeof method !== "object") return false;
    const record = method as Record<string, unknown>;
    return record.method === "mfa/recovery_code" && typeof record.timestamp === "number" &&
      Number.isSafeInteger(record.timestamp) && record.timestamp > 0 && record.timestamp <= now;
  });
}
