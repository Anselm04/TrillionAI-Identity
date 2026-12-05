/** Limit only direct provider recovery/resend POSTs. The SDK still owns
 * proof, PKCE state, redirect selection, and interpretation of provider replies. */
export function recoveryMailTransport(
  providerUrl: string,
  outbound: typeof fetch,
  timeoutMs = 8_000,
): typeof fetch {
  const base = new URL(providerUrl.replace(/\/+$/, "") + "/");
  const paths = new Set(["auth/v1/recover", "auth/v1/resend"].map(path=>new URL(path,base).pathname));
  return (input, init) => {
    const request = input instanceof Request ? input : null;
    let url: URL;
    try { url = new URL(request?.url ?? String(input)); }
    catch { return outbound(input, init); }
    if (url.origin !== base.origin || url.username || url.password ||
        !paths.has(url.pathname) || (init?.method ?? request?.method)?.toUpperCase() !== "POST") {
      return outbound(input, init);
    }
    const callerSignal = init?.signal ?? request?.signal;
    const deadline = AbortSignal.timeout(timeoutMs);
    return outbound(input, {
      ...init,
      redirect:"error",
      cache:"no-store",
      signal:callerSignal ? AbortSignal.any([callerSignal,deadline]) : deadline,
    });
  };
}
