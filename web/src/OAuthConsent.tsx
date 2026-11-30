import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { authorizationId, createConsentClient, type ConsentAction, type ConsentDetails } from "./oauth-consent";
import { sameClientSession } from "./session-continuity";
import { supabase } from "./supabase";

export function OAuthConsent({ session }: { session: Session }) {
  const id = authorizationId(window.location.search);
  const [details, setDetails] = useState<ConsentDetails>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const initial = useRef(session);
  const client = useRef<ReturnType<typeof createConsentClient> | null>(null);

  async function currentSession() {
    const { data } = await supabase.auth.getSession();
    if (!data.session || !sameClientSession(initial.current, data.session)) throw Error("Session changed");
    return data.session;
  }

  useEffect(() => {
    if (!id) return;
    const authorization = id;
    const controller = new AbortController();
    async function load() {
      client.current = createConsentClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
      const current = await currentSession();
      const result = await client.current.load(authorization, current.access_token,
        AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]));
      await currentSession();
      if (controller.signal.aborted) return;
      if (result.kind === "redirect") window.location.replace(result.url);
      else setDetails(result.details);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError("This authorization request is unavailable. Start again from the application.");
    });
    return () => { controller.abort(); pending.current?.abort(); };
  }, [id]);

  async function decide(action: ConsentAction) {
    if (!id || !details || !client.current || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const current = await currentSession();
      const destination = await client.current.decide(id, current.access_token, action, details.callback,
        AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]));
      await currentSession();
      if (!controller.signal.aborted) window.location.replace(destination);
    } catch {
      if (!controller.signal.aborted) setError("Your decision could not be confirmed. Start again from the application.");
    }
  }

  if (!id || error) return <section><p role="alert">{error || "Invalid authorization request."}</p><a href="/">Return to Identity</a></section>;
  if (!details) return <section aria-busy="true">Checking the authorization request…</section>;
  return <section>
    <h2>Continue to {details.clientName}</h2>
    <p>Signed in as {session.user.email}</p>
    <p>Return address <strong>{details.callback.origin}</strong></p>
    {details.scope && <p>Requested access <strong>{details.scope}</strong></p>}
    <button disabled={busy} onClick={() => void decide("approve")}>Allow</button>{" "}
    <button disabled={busy} className="secondary" onClick={() => void decide("deny")}>Deny</button>
  </section>;
}
