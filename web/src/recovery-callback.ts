/** Use a fixed message for a provider-denied standard link; no credential
 * is read or trusted here. Valid standard callbacks remain SDK-owned. */
export function readRecoveryCallback(url: URL) {
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (url.pathname === "/reset") {
    const query = url.searchParams;
    if (["code", "token", "token_hash", "access_token", "refresh_token"]
      .some(name => query.has(name) || fragment.has(name))) return null;
    const queryCodes = query.getAll("error_code");
    const fragmentCodes = fragment.getAll("error_code");
    // Auth's PKCE denial can duplicate its indication in query and hash.
    // Reject duplicates within one location or disagreements between them.
    if (queryCodes.length > 1 || fragmentCodes.length > 1) return null;
    const codes = [...queryCodes, ...fragmentCodes];
    return codes.length > 0 && codes.every(code => code === "otp_expired")
      ? { token: null, cleanPath: url.pathname }
      : null;
  }
  if (url.pathname !== "/reset/assisted") return null;
  if (!fragment.has("token_hash")) return null;
  const tokens = fragment.getAll("token_hash");
  const token = tokens.length === 1 && /^[A-Za-z0-9_-]{1,512}$/.test(tokens[0]!)
    ? tokens[0]!
    : null;
  return { token, cleanPath: url.pathname };
}
