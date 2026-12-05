/** Keep the provider wait bounded without retrying or following a redirect. */
export function boundedAuthProviderFetch(timeoutMs = 8_000, transport = fetch): typeof fetch {
  const deadline = AbortSignal.timeout(timeoutMs);
  return (input, init) => {
    const original = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = original ? AbortSignal.any([original, deadline]) : deadline;
    return transport(input, { ...init, redirect: "error", signal });
  };
}
