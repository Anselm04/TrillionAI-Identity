/** Keep the provider wait bounded without retrying or following a redirect. */
export function boundedAuthProviderFetch(timeoutMs = 8_000, transport = fetch): typeof fetch {
  const deadline = AbortSignal.timeout(timeoutMs);
  return (input, init) => {
    const original = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = original ? AbortSignal.any([original, deadline]) : deadline;
    return transport(input, { ...init, redirect: "error", signal });
  };
}

/** Keep SDK backoff from starting a new rotation attempt after our deadline. */
export function refreshProviderDeadline(timeoutMs = 8_000, transport = fetch) {
  const deadline = AbortSignal.timeout(timeoutMs);
  const timedOut = () => Response.json({ message: "Provider deadline elapsed" }, { status: 408 });
  const request: typeof fetch = async (input, init) => {
    if (deadline.aborted) return timedOut();
    const original = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = original ? AbortSignal.any([original, deadline]) : deadline;
    try {
      return await transport(input, { ...init, redirect: "error", signal });
    } catch (error) {
      // Pinned Auth JS retries transport errors and 502/503/504, not 408.
      // This local response stops the SDK instead of sending another request.
      if (deadline.aborted) return timedOut();
      throw error;
    }
  };
  return { signal: deadline, request };
}
