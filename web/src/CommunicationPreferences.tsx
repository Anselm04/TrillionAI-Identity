import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { confirmedOptionalEmailPreference } from "./communication-preference";
import { RequestGeneration } from "./request-generation";
import { IdentityStatus } from "./IdentityStatus";
import type { ClientSessionSnapshot } from "./session-continuity";

const path = "/account/communication-preferences";

/** Parent keys this by verified account and provider session. */
export function CommunicationPreferences({ session }: { session: ClientSessionSnapshot }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [draft, setDraft] = useState(false);
  const [working, setWorking] = useState(true);
  const [message, setMessage] = useState("");
  const generations = useRef(new RequestGeneration());
  const saving = useRef(false);
  const initialSession = useRef(session);

  async function load(snapshot: ClientSessionSnapshot) {
    const ticket = generations.current.begin();
    setMessage("");
    setWorking(true);
    const result = await api(path, "GET", undefined, snapshot);
    if (!generations.current.isCurrent(ticket)) return;
    const value = result.ok ? confirmedOptionalEmailPreference(result.status,result.data) : null;
    setSaved(value);
    if (value === null) setMessage("Could not load your communication preferences.");
    else setDraft(value);
    setWorking(false);
  }

  useEffect(() => {
    void load(initialSession.current);
    return () => generations.current.invalidate();
  }, []);

  async function save() {
    if (working || saving.current || saved === null || draft === saved) return;
    saving.current = true;
    setWorking(true);
    setMessage("");
    const ticket = generations.current.begin();
    const result = await api(path, "PATCH", { optional_email_updates: draft }, session);
    if (!generations.current.isCurrent(ticket)) return;
    if (result.ok && confirmedOptionalEmailPreference(result.status,result.data) === draft) {
      setSaved(draft);
      setMessage("Communication preference saved.");
    } else {
      setSaved(null);
      setMessage("The change could not be confirmed. Reload to see your saved preference.");
    }
    saving.current = false;
    setWorking(false);
  }

  return <section aria-labelledby="communication-preferences-heading">
    <h2 id="communication-preferences-heading">Communication preferences</h2>
    <p>Changes here do not affect password reset, verification, or account security emails.</p>
    {saved !== null && <>
      <label><input type="checkbox" checked={draft} disabled={working}
        onChange={event => setDraft(event.target.checked)}/> Optional account email updates</label>
      <button type="button" disabled={working || draft === saved}
        onClick={() => void save()}>Save communication preference</button>
    </>}
    {saved === null && !working && <button type="button"
      onClick={() => void load(session)}>Reload communication preferences</button>}
    <IdentityStatus message={working ? (saved === null ? "Loading preferences…" : "Saving preference…") : message}/>
  </section>;
}
