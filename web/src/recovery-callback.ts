/** Read only the token intended for the dedicated recovery route. */
export function readRecoveryCallback(url: URL) {
  if (url.pathname !== "/reset/assisted" || !url.searchParams.has("token_hash")) return null;
  const tokens = url.searchParams.getAll("token_hash");
  const token = tokens.length === 1 && /^[A-Za-z0-9_-]{1,512}$/.test(tokens[0]!)
    ? tokens[0]!
    : null;
  return { token, cleanPath: url.pathname };
}
