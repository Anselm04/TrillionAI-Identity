function safeApiOrigin(raw: string) {
  const url = new URL(raw);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== "https:" && !(loopback && url.protocol === "http:"))) {
    throw new Error("Email link sign-in requires a valid Identity API origin");
  }
  return url.origin;
}

/** Route only the SDK's opt-in PKCE mail request through Identity's neutral delivery API. */
export function emailLinkTransport(options: {
  providerUrl: string;
  apiUrl: string;
  callbackUrl: string;
  transport?: typeof fetch;
}): typeof fetch {
  const outbound = options.transport ?? globalThis.fetch.bind(globalThis);
  const path = new URL("auth/v1/otp", options.providerUrl.replace(/\/+$/, "") + "/");
  const endpoint = new URL("/auth/passwordless/link", safeApiOrigin(options.apiUrl));
  return async (input, init) => {
    let url: URL;
    try { url = new URL(input instanceof Request ? input.url : String(input)); }
    catch { return outbound(input, init); }
    if (url.origin !== path.origin || url.pathname !== path.pathname ||
        url.searchParams.get("redirect_to") !== options.callbackUrl) return outbound(input, init);
    if (url.searchParams.getAll("redirect_to").length !== 1) return new Response(null, { status: 400 });
    const request = new Request(input, init);
    if (request.method !== "POST") return new Response(null, { status: 400 });
    let data: unknown;
    try { data = await request.json(); } catch { return new Response(null, { status: 400 }); }
    if (typeof data !== "object" || data === null || !("email" in data) ||
        typeof data.email !== "string" || !("create_user" in data) || data.create_user !== false ||
        !("code_challenge_method" in data) || data.code_challenge_method !== "s256" ||
        !("code_challenge" in data) || typeof data.code_challenge !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(data.code_challenge)) return new Response(null, { status: 400 });
    return outbound(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: data.email, codeChallenge: data.code_challenge }),
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: request.signal,
    });
  };
}
