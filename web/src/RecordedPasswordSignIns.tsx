import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { api } from "./api";
import { RequestGeneration } from "./request-generation";
import { IdentityStatus } from "./IdentityStatus";

import { confirmedRecordedPasswordSignIns } from "./recorded-password-sign-ins-receipt";

export function RecordedPasswordSignIns({ session }: { session: Session }) {
  const operations = useRef(new RequestGeneration());
  const running = useRef(false);
  const [dates, setDates] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => () => {
    operations.current.invalidate();
    running.current = false;
  }, []);

  async function load() {
    if (running.current) return;
    running.current = true;
    const ticket = operations.current.begin();
    setBusy(true);
    setDates(null);
    setUnavailable(false);
    const response = await api("/account/recorded-password-sign-ins", "GET", undefined, session);
    if (!operations.current.isCurrent(ticket)) return;
    running.current = false;
    setBusy(false);
    const result = response.ok ? confirmedRecordedPasswordSignIns(response.status, response.data) : null;
    if (result === null) {
      setUnavailable(true);
      return;
    }
    setDates(result);
  }

  const status = busy ? "Loading recorded sign-ins."
    : unavailable ? "Recorded sign-ins couldn’t be loaded. Try again."
    : dates === null ? ""
    : dates.length === 0 ? "No sign-ins were recorded from this source in the last 30 days."
    : dates.length === 1 ? "1 recorded sign-in loaded."
    : `${dates.length} recorded sign-ins loaded.`;

  return <section aria-labelledby="recorded-sign-ins">
    <h3 id="recorded-sign-ins">Recorded password sign-ins</h3>
    <p>Up to 25 password sign-ins from the last 30 days that were handled by the Identity API. Other sign-ins aren’t shown here.</p>
    <button type="button" disabled={busy} onClick={() => void load()}>
      {busy ? "Loading…" : "View recorded sign-ins"}
    </button>
    <IdentityStatus message={status}/>
    {dates && dates.length > 0 && <ol>{dates.map((stamp, index) => <li key={stamp + ":" + index}>
      <time dateTime={stamp}>{new Date(stamp).toLocaleString()}</time>
    </li>)}</ol>}
  </section>;
}
