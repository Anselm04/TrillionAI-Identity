export type ConsentDetails = { clientName: string; scope: string; callback: URL };
export type ConsentAction = "approve" | "deny";

export function authorizationId(search: string): string | null {
  const values = new URLSearchParams(search).getAll("authorization_id");
  const id = values[0];
  return values.length === 1 && /^[A-Za-z0-9_-]{16,128}$/.test(id) ? id : null;
}

function httpsCallback(value: unknown): URL {
  if (typeof value !== "string" || value.length > 8192 || /[\s\\#]/.test(value)) {
    throw Error("Invalid callback");
  }
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) throw Error("Invalid callback");
  return url;
}

export function consentRedirect(value: unknown, action: ConsentAction, callback?: URL): string {
  const target = httpsCallback(value);
  const parameters = target.searchParams;
  const states = parameters.getAll("state");
  const codes = parameters.getAll("code");
  const errors = parameters.getAll("error");
  if (states.length !== 1 || !states[0] ||
      (action === "approve" && (codes.length !== 1 || !codes[0] || errors.length)) ||
      (action === "deny" && (errors.length !== 1 || errors[0] !== "access_denied" || codes.length))) {
    throw Error("Invalid OAuth response");
  }
  if (callback) {
    for (const name of ["state", "code", "error", "error_description", "error_uri"]) {
      parameters.delete(name);
    }
    const expected = new URL(callback);
    expected.searchParams.sort();
    parameters.sort();
    if (target.href !== expected.href) throw Error("Callback changed");
  }
  return String(value);
}

export function createConsentClient(projectUrl: string, key: string, request = fetch) {
  const project = new URL(projectUrl);
  if (project.protocol !== "https:" || project.username || project.password ||
      project.pathname !== "/" || project.search || project.hash) {
    throw Error("Invalid Auth project");
  }

  async function send(id: string, token: string, signal: AbortSignal, action?: ConsentAction) {
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(id)) throw Error("Invalid authorization");
    signal.throwIfAborted();
    const suffix = action ? "/consent" : "";
    const response = await request(new URL(`/auth/v1/oauth/authorizations/${id}${suffix}`, project), {
      method: action ? "POST" : "GET",
      headers: { apikey: key, Authorization: `Bearer ${token}`, ...(action ? { "Content-Type": "application/json" } : {}) },
      body: action ? JSON.stringify({ action }) : undefined,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal,
    });
    if (!response.ok) throw Error("Authorization unavailable");
    return response.json();
  }

  return {
    async load(id: string, token: string, signal: AbortSignal): Promise<
      { kind: "decision"; details: ConsentDetails } | { kind: "redirect"; url: string }
    > {
      const response = await send(id, token, signal);
      if (typeof response?.redirect_url === "string") {
        // Supabase returns this shape for previously granted consent.
        return { kind: "redirect", url: consentRedirect(response.redirect_url, "approve") };
      }
      if (response?.authorization_id !== id || typeof response.client?.id !== "string" ||
          (response.client.name !== undefined && typeof response.client.name !== "string") ||
          (response.scope !== undefined && typeof response.scope !== "string")) {
        throw Error("Invalid consent details");
      }
      return { kind: "decision", details: {
        clientName: response.client.name || response.client.id,
        scope: response.scope ?? "",
        callback: httpsCallback(response.redirect_uri),
      } };
    },
    async decide(id: string, token: string, action: ConsentAction, callback: URL, signal: AbortSignal) {
      const response = await send(id, token, signal, action);
      return consentRedirect(response?.redirect_url, action, callback);
    },
  };
}
