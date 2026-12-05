import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { confirmedProfileName, pendingProfileName, profileNameLimit } from "./profile-editor-state";
import { RequestGeneration } from "./request-generation";
import { IdentityStatus } from "./IdentityStatus";
import type { ClientSessionSnapshot } from "./session-continuity";

/** Parent keys this by Auth session, not rotating access token. */
export function ProfileEditor({ session }: { session: ClientSessionSnapshot }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [working, setWorking] = useState(true);
  const [message, setMessage] = useState("");
  const generation = useRef(new RequestGeneration());
  const saving = useRef(false);
  const initialSession = useRef(session);

  async function load(snapshot: ClientSessionSnapshot) {
    const ticket = generation.current.begin();
    setWorking(true);
    setMessage("");
    const result = await api("/account/profile", "GET", undefined, snapshot);
    if (!generation.current.isCurrent(ticket)) return;
    const name = result.ok ? confirmedProfileName(result.status, result.data) : null;
    if (name === null) {
      setMessage("Could not load your profile.");
    } else {
      setSaved(name);
      setDraft(name);
    }
    setWorking(false);
  }

  useEffect(() => {
    void load(initialSession.current);
    return () => generation.current.invalidate();
  }, []);

  async function save() {
    const next = pendingProfileName(saved, draft);
    if (working || saving.current || next === undefined) return;
    saving.current = true;
    setWorking(true);
    setMessage("");
    const ticket = generation.current.begin();
    const result = await api("/account/profile", "PATCH", { display_name: next }, session);
    if (!generation.current.isCurrent(ticket)) return;
    if (result.ok && confirmedProfileName(result.status, result.data) === next) {
      setSaved(next);
      setDraft(next);
      setMessage("Profile saved.");
    } else if (result.ok || result.status === 0 || result.status >= 500) {
      setSaved(null);
      setMessage("The change could not be confirmed. Reload to see your saved profile.");
    } else {
      setMessage("Could not save your profile. Please retry.");
    }
    saving.current = false;
    setWorking(false);
  }

  return <section aria-labelledby="profile-editor-heading">
    <h2 id="profile-editor-heading">Profile</h2>
    <label>Display name
      <input value={draft} maxLength={profileNameLimit} disabled={saved === null || working}
        onChange={event => setDraft(event.target.value)}/>
    </label>
    <button type="button" disabled={working || pendingProfileName(saved, draft) === undefined}
      onClick={() => void save()}>Save profile</button>
    {saved === null && !working && <button type="button" onClick={() => void load(session)}>Retry profile load</button>}
    <IdentityStatus message={working ? (saved === null ? "Loading profile…" : "Saving profile…") : message}/>
  </section>;
}
