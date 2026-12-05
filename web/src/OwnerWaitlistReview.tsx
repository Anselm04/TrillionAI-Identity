import { useId, useState } from "react";
import type { ApiResult } from "./api";
import { useScopedOperation } from "./use-scoped-operation";
import { validatedWaitlistPage, type WaitlistCursor, type WaitlistRequest } from "./owner-waitlist-page";

export function OwnerWaitlistReview({ load }: { load: (after: WaitlistCursor | null) => Promise<ApiResult> }) {
  const heading = useId();
  const [rows, setRows] = useState<WaitlistRequest[]>([]);
  const [next, setNext] = useState<WaitlistCursor | null>(null);
  const operation = useScopedOperation(() => { setRows([]); setNext(null); });

  function open(after: WaitlistCursor | null) {
    void operation.run(async ticket => {
      setRows([]);
      setNext(null);
      operation.setMessage("Loading pending signup requests.");
      let response: ApiResult | null = null;
      try { response = await load(after); } catch { /* only fixed messages are displayed */ }
      if (!operation.current(ticket)) return;
      const result = response?.ok ? validatedWaitlistPage(response.data) : null;
      if (!result) {
        operation.setMessage(response && !response.ok && (response.status === 401 || response.status === 403)
          ? "Verify private owner access before reviewing requests."
          : "The waitlist page could not be verified. Load the first page to try again.");
        return;
      }
      setRows(result.requests);
      setNext(result.next);
      operation.setMessage(result.requests.length
        ? `${result.requests.length} pending requests on this page.`
        : "No pending requests on this page.");
    });
  }

  return <section aria-labelledby={heading} aria-busy={operation.busy}>
    <h2 id={heading}>Signup waitlist</h2>
    <p className="muted">Opening the queue is audited. The review list does not send email or grant signup access.</p>
    <button type="button" disabled={operation.busy} onClick={() => open(null)}>Load first page</button>
    <button type="button" onClick={operation.invalidate}>Clear list</button>
    <p role="status">{operation.message}</p>
    {rows.length > 0 && <ul>{rows.map(row => <li key={row.request_id}>
      {row.email} · expires <time dateTime={row.expires_at}>{new Date(row.expires_at).toLocaleString()}</time>
    </li>)}</ul>}
    {next && <button type="button" disabled={operation.busy} onClick={() => open(next)}>Next page</button>}
  </section>;
}
