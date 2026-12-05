import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { ApiResult } from "./api";
import { AccountOperationGate } from "./account-operation-gate";
import { customerLookupMessage, customerLookupSelector, verifiedCustomerLookup,
  type CustomerSelector, type LookupMethod } from "./owner-customer-lookup";

export function OwnerCustomerLookup({ ownerId, lookup }: {
  ownerId: string;
  lookup: (selector: CustomerSelector) => Promise<ApiResult>;
}) {
  const hint = useId();
  const heading = useId();
  const gate = useRef(new AccountOperationGate()).current;
  useEffect(() => () => gate.invalidate(), [gate]);
  const [method, setMethod] = useState<LookupMethod>("email");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [customerId, setCustomerId] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selector = customerLookupSelector(method, input);
    if (!selector) {
      setCustomerId("");
      setStatus(method === "email" ? "Enter the complete verified email." : "Enter the complete customer ID.");
      return;
    }
    const ticket = gate.begin();
    if (ticket === null) return;
    setBusy(true);
    setInput("");
    setStatus("Checking for an exact match.");
    setCustomerId("");
    try {
      const response = await lookup(selector);
      if (!gate.current(ticket)) return;
      if (!response.ok) {
        setStatus(customerLookupMessage(response.status));
        return;
      }
      const verified = verifiedCustomerLookup(response.data, selector, ownerId);
      if (!verified) {
        setStatus(customerLookupMessage(503));
        return;
      }
      setCustomerId(verified);
      setStatus("Exact match found.");
    } catch {
      if (gate.current(ticket)) setStatus(customerLookupMessage(503));
    } finally {
      if (gate.finish(ticket)) setBusy(false);
    }
  }

  return <section aria-labelledby={heading}>
    <h2 id={heading}>Customer lookup</h2>
    <p id={hint} className="muted">Find a customer by exact ID or verified email. Lookups are recorded and return only the customer ID.</p>
    <form onSubmit={event => void submit(event)} aria-busy={busy} aria-describedby={hint}>
      <label>Search by
        <select value={method} disabled={busy} onChange={event => {
          setMethod(event.target.value === "customer_id" ? "customer_id" : "email");
          setInput(""); setStatus(""); setCustomerId("");
        }}>
          <option value="email">Verified email</option>
          <option value="customer_id">Customer ID</option>
        </select>
      </label>
      <label>{method === "email" ? "Verified email" : "Customer ID"}
        <input type={method === "email" ? "email" : "text"}
          autoComplete="off" spellCheck={false} maxLength={method === "email" ? 254 : 36}
          value={input} onChange={event => { setInput(event.target.value); setStatus(""); setCustomerId(""); }}
          required disabled={busy} aria-describedby={hint}/>
      </label>
      <button disabled={busy}>Find customer</button>
    </form>
    <p role="status">{status}</p>
    {customerId && <p>Customer ID: <code>{customerId}</code>{" "}
      <button type="button" onClick={() => { setCustomerId(""); setStatus(""); }}>Clear result</button>
    </p>}
  </section>;
}
