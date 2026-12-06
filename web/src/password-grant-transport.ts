/** Bound only the configured provider's browser password grant. The SDK
 * remains responsible for processing credentials and owning the session. */
export function passwordGrantTransport(
  providerUrl: string,
  outbound: typeof fetch = globalThis.fetch.bind(globalThis),
  timeoutMs = 8_000,
): typeof fetch {
  const target = new URL("auth/v1/token?grant_type=password", providerUrl.replace(/\/+$/, "") + "/");
  return (input, init) => {
    const request = input instanceof Request ? input : null;
    let url: URL;
    try { url = new URL(request?.url ?? String(input)); }
    catch { return outbound(input, init); }
    const method = init?.method ?? request?.method;
    if (url.href !== target.href || method?.toUpperCase() !== "POST") return outbound(input, init);
    const source = init?.signal ?? request?.signal;
    const deadline = AbortSignal.timeout(timeoutMs);
    return outbound(input, {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: source ? AbortSignal.any([source, deadline]) : deadline,
    });
  };
}
