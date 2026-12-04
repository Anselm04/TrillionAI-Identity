import { useState } from "react";
import { useLoginIntent } from "./login-intent";
import { browserSessionPolicy, saveBrowserSessionPreference, supabase } from "./supabase";

/** Initial signed-out selection only: never move a live session between stores. */
export function BrowserSignInPreference() {
  const intent = useLoginIntent();
  const [error, setError] = useState("");
  if (window.location.pathname !== "/" || window.location.search || window.location.hash) return null;
  const { mode } = browserSessionPolicy;
  if (mode === "memory") return <p role="status">Browser session storage is unavailable. Sign-in will not persist across reloads.</p>;

  async function choose(keepSignedIn: boolean) {
    if (!intent || intent.active || keepSignedIn === (mode === "shared")) return;
    await intent.run("session-preference", async () => {
      setError("");
      try {
        const current = await supabase.auth.getSession();
        if (current.error || current.data.session) return;
        saveBrowserSessionPreference(keepSignedIn);
        window.location.reload();
      } catch {
        setError("Could not change the browser sign-in preference.");
      }
    });
  }

  return <section aria-label="Browser sign-in preference">
    <label><input type="checkbox" checked={mode === "shared"} disabled={Boolean(intent?.active)}
      onChange={event => { void choose(event.currentTarget.checked); }}/> Keep me signed in</label>
    <p className="muted">With this off, the session uses this tab’s storage. Your browser may restore or duplicate tabs.
      Changing the setting reloads this page. Request a fresh link if you already requested one.</p>
    {error && <p role="status">{error}</p>}
  </section>;
}
