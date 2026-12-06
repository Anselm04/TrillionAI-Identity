export const identityApiTimeoutMs = 30_000;

export class IdentityApiDeadlineExceeded extends Error {
  constructor() {
    super("Identity request deadline exceeded");
    this.name = "IdentityApiDeadlineExceeded";
  }
}

/** One attempt, with one deadline spanning both response headers and body. */
export async function readIdentityApiResponse(url: URL, request: RequestInit, timeoutMs = identityApiTimeoutMs) {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    // This is a Bearer-only API, even when a product shares the API origin.
    const response = await fetch(url, { ...request, credentials: "omit", signal });
    const data: unknown = await response.json().catch(() => ({}));
    // Never interpret an incomplete response body as successful JSON.
    signal.throwIfAborted();
    return { response, data };
  } catch (error) {
    if (signal.aborted) throw new IdentityApiDeadlineExceeded();
    throw error;
  }
}

export function identityApiDeadlineMessage(method: string): string {
  return /^(GET|HEAD)$/i.test(method)
    ? "The Identity server took too long to respond."
    : "The request timed out. Check the current state before retrying.";
}
