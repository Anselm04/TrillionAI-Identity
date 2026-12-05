import { useEffect, useId, useRef, useState } from "react";
import { AccountOperationGate } from "./account-operation-gate";
import { createIdentityPolicyReceipts, type IdentityPolicyKind } from "./policy-receipts";
import { clientSessionId } from "./session-continuity";

type ReceiptOptions = Parameters<typeof createIdentityPolicyReceipts>[0];
type Prepared = Awaited<ReturnType<ReturnType<typeof createIdentityPolicyReceipts>["prepare"]>>;
export type IdentityPolicyReviewProps = {
  enabled?: boolean;
  kind: IdentityPolicyKind;
  options: ReceiptOptions;
};

/** Optional host presentation; not a signup or authorization gate. */
export function IdentityPolicyReview({ enabled = false, kind, options }: IdentityPolicyReviewProps) {
  const id = clientSessionId(options.expectedSession.access_token);
  if (!enabled || !id) return null;
  return <Review key={JSON.stringify([options.expectedSession.user.id, id, kind])}
    kind={kind} options={options}/>;
}

function Review({ kind, options }: Omit<IdentityPolicyReviewProps, "enabled">) {
  const title = useId();
  const gate = useRef(new AccountOperationGate()).current;
  const submitting = useRef<Prepared | null>(null);
  useEffect(() => () => gate.invalidate(), [gate]);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const isTerms = kind === "terms";
  const label = isTerms ? "Terms" : "Privacy notice";

  async function show() {
    const ticket = gate.begin();
    if (ticket === null) return;
    setBusy(true);
    setPrepared(null);
    setStatus("Checking the current document.");
    try {
      const next = await createIdentityPolicyReceipts(options).prepare(kind);
      if (!gate.current(ticket)) return;
      setPrepared(next);
      setStatus(next.recordedAt ? "Your response is already recorded for this version." : "Current document verified.");
    } catch {
      if (gate.current(ticket)) setStatus("The current document could not be verified.");
    } finally {
      if (gate.finish(ticket)) setBusy(false);
    }
  }

  async function record(document: Prepared) {
    if (document !== prepared || document.recordedAt || submitting.current === document) return;
    const ticket = gate.begin();
    if (ticket === null) return;
    setBusy(true);
    submitting.current = document;
    setStatus("Recording your response.");
    try {
      const recordedAt = await document.record();
      if (!gate.current(ticket)) return;
      setPrepared({ ...document, recordedAt });
      setStatus(isTerms ? "Terms accepted for this version." : "Privacy notice acknowledged for this version.");
    } catch {
      if (!gate.current(ticket)) return;
      setPrepared(null);
      setStatus("Your response could not be confirmed. Review the current document before trying again.");
    } finally {
      if (gate.finish(ticket)) setBusy(false);
    }
  }

  function close() {
    gate.invalidate();
    setBusy(false);
    setPrepared(null);
    setStatus("");
  }

  return <section aria-labelledby={title} aria-busy={busy}>
    <h2 id={title}>{label}</h2>
    <button type="button" disabled={busy} onClick={() => void show()}>Review current {label.toLowerCase()}</button>
    {(prepared || busy) && <button type="button" onClick={close} disabled={busy && prepared !== null}>Close review</button>}
    <p role="status">{status}</p>
    {prepared && <>
      <p>Document version: <code>{prepared.version}</code></p>
      <pre tabIndex={0} aria-label={label + " document"}>{prepared.content}</pre>
      {!prepared.recordedAt && <button type="button" disabled={busy} onClick={() => void record(prepared)}>
        {isTerms ? "Accept terms" : "Acknowledge privacy notice"}
      </button>}
    </>}
  </section>;
}
