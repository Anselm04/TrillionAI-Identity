import { useId, useState } from "react";
import type { ApiResult } from "./api";
import { IdentityStatus } from "./IdentityStatus";
import { useScopedOperation } from "./use-scoped-operation";
import { validatedDomainJoinPage, type DomainJoinRequest } from "./domain-join-page";

const neutralReceipt = "If eligible, your request will be available for review.";

export function DomainJoinIntake({ submit }: { submit:() => Promise<ApiResult> }) {
  const heading = useId();
  const operation = useScopedOperation(() => {});
  function request() {
    void operation.run(async ticket => {
      let response:ApiResult|null = null;
      try { response = await submit(); } catch { /* no provider message is displayed */ }
      if (!operation.current(ticket)) return;
      if (response?.ok && response.status===202 && typeof response.data === "object" && response.data !== null &&
          Object.keys(response.data).length === 1 && "message" in response.data &&
          response.data.message === neutralReceipt) {
        operation.setMessage(neutralReceipt);
      } else {
        operation.setMessage("Your request could not be confirmed. Try again later.");
      }
    });
  }
  return <section aria-labelledby={heading} aria-busy={operation.busy}>
    <h2 id={heading}>Request to join an organisation</h2>
    <p>If your verified email domain is eligible, an organisation owner can review your request. This does not grant access.</p>
    <button type="button" disabled={operation.busy} onClick={request}>Request organisation review</button>
    <IdentityStatus message={operation.message}/>
  </section>;
}

export function DomainJoinReview({ load }: { load:(after:string|null) => Promise<ApiResult> }) {
  const heading = useId();
  const [rows,setRows] = useState<DomainJoinRequest[]>([]);
  const [next,setNext] = useState<string|null>(null);
  const clear = () => { setRows([]); setNext(null); };
  const operation = useScopedOperation(clear);
  function open(after:string|null) {
    void operation.run(async ticket => {
      clear();
      operation.setMessage("Loading domain join requests.");
      let response:ApiResult|null = null;
      try { response = await load(after); } catch { /* no provider message is displayed */ }
      if (!operation.current(ticket)) return;
      const page = response?.ok && response.status===200 ? validatedDomainJoinPage(response.data,after) : null;
      if (!page) {
        operation.setMessage(response && !response.ok && response.status === 401
          ? "Verify your authenticator again before reviewing requests."
          : "The review page could not be confirmed. Reload to try again.");
        return;
      }
      setRows(page.requests);
      setNext(page.next);
      operation.setMessage(page.requests.length ? "Pending domain join requests loaded." : "No pending requests on this page.");
    });
  }
  return <section aria-labelledby={heading} aria-busy={operation.busy}>
    <h3 id={heading}>Domain join requests</h3>
    <p>Review is audited. Use Organisation invitations separately if you choose to invite someone. Opening this list does not grant access or send email.</p>
    <button type="button" disabled={operation.busy} onClick={() => open(null)}>Load domain join requests</button>
    <button type="button" onClick={operation.invalidate}>Clear domain join requests</button>
    <IdentityStatus message={operation.message}/>
    {rows.length > 0 && <ul>{rows.map(row => <li key={row.request_id}>
      {row.email} · <time dateTime={row.requested_at}>{new Date(row.requested_at).toLocaleString()}</time>
    </li>)}</ul>}
    {next && <button type="button" disabled={operation.busy} onClick={() => open(next)}>Next domain join page</button>}
  </section>;
}
