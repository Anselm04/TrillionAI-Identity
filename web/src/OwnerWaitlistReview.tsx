import { useId, useState } from "react";
import type { ApiResult } from "./api";
import { useScopedOperation } from "./use-scoped-operation";
import { validatedWaitlistPage, type WaitlistCursor, type WaitlistRequest } from "./owner-waitlist-page";

import { verifiedWaitlistDecision, waitlistDecisionRequest,
  type WaitlistDecision, type WaitlistDecisionRequest } from "./owner-waitlist-decision";

type PendingDecision = { request: WaitlistRequest; choice: WaitlistDecision };
export function OwnerWaitlistReview({ load, decide }: {
  load: (after: WaitlistCursor | null) => Promise<ApiResult>;
  decide?: (path: string, body: WaitlistDecisionRequest) => Promise<ApiResult>;
}) {
  const heading = useId();
  const [rows, setRows] = useState<WaitlistRequest[]>([]);
  const [next, setNext] = useState<WaitlistCursor | null>(null);
  const [pending, setPending] = useState<PendingDecision | null>(null);
  const operation = useScopedOperation(() => { setRows([]); setNext(null); setPending(null); });
  const confirmationHint = useId();

  function open(after: WaitlistCursor | null) {
    void operation.run(async ticket => {
      setRows([]);
      setNext(null);
      setPending(null);
      operation.setMessage("Loading pending signup requests.");
      let response: ApiResult | null = null;
      try { response = await load(after); } catch { /* only fixed messages are displayed */ }
      if (!operation.current(ticket)) return;
      const result = response?.ok && response.status===200 ? validatedWaitlistPage(response.data,after) : null;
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

  function confirm(selection: PendingDecision) {
    if (!decide || !rows.some(row => row === selection.request)) return;
    const action = waitlistDecisionRequest(selection.request.request_id, selection.choice);
    if (!action) return;
    void operation.run(async ticket => {
      setRows([]);
      setNext(null);
      setPending(null);
      operation.setMessage("Recording the confirmed decision.");
      let response: ApiResult | null = null;
      try { response = await decide(action.path, action.body); } catch { /* outcome remains unconfirmed */ }
      if (!operation.current(ticket)) return;
      if (response?.ok && response.status===200 && verifiedWaitlistDecision(response.data, selection.choice)) {
        operation.setMessage(selection.choice === "approve"
          ? "Approved a 24-hour signup attempt. No account was created or email sent. Reload to see remaining requests."
          : "Request declined. Reload to see remaining requests.");
        return;
      }
      operation.setMessage(response && !response.ok && (response.status === 401 || response.status === 403)
        ? "Verify private owner access and reload before considering a decision."
        : "The decision could not be confirmed. Reload the queue before taking another action.");
    });
  }

  return <section aria-labelledby={heading} aria-busy={operation.busy}>
    <h2 id={heading}>Signup waitlist</h2>
    <p className="muted">Opening the queue is audited. The review list does not send email or grant signup access.</p>
    <button type="button" disabled={operation.busy || pending !== null} onClick={() => open(null)}>Load first page</button>
    <button type="button" onClick={operation.invalidate}>Clear list</button>
    <p role="status">{operation.message}</p>
    {rows.length > 0 && <ul>{rows.map(row => <li key={row.request_id}>
      {row.email} · expires <time dateTime={row.expires_at}>{new Date(row.expires_at).toLocaleString()}</time>
      {decide && <>{" "}<button type="button" disabled={operation.busy || pending !== null}
        aria-label={`Approve request from ${row.email}`}
        onClick={() => setPending({request:row,choice:"approve"})}>Approve</button>{" "}
        <button type="button" disabled={operation.busy || pending !== null}
          aria-label={`Decline request from ${row.email}`}
          onClick={() => setPending({request:row,choice:"decline"})}>Decline</button></>}
    </li>)}</ul>}
    {pending && decide && <fieldset aria-describedby={confirmationHint}>
      <legend>Confirm {pending.choice} for {pending.request.email}</legend>
      <p id={confirmationHint}>{pending.choice === "approve"
        ? "Allow this address to attempt signup for 24 hours. This does not create an account or send email."
        : "Close this request without changing any independently issued signup approval."}</p>
      <button type="button" autoFocus onClick={() => setPending(null)}>Cancel decision</button>
      <button type="button" onClick={() => confirm(pending)}>Confirm {pending.choice}</button>
    </fieldset>}
    {next && <button type="button" disabled={operation.busy || pending !== null} onClick={() => open(next)}>Next page</button>}
  </section>;
}
