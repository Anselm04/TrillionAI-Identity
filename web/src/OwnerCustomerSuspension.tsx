import { useId, useState, type FormEvent } from "react";
import type { ApiResult } from "./api";
import { useScopedOperation } from "./use-scoped-operation";
import { customerSuspensionAction, customerSuspensionPath, parseCustomerSuspension,
  type CustomerSuspensionAction, type CustomerSuspensionState } from "./owner-customer-suspension";

export function OwnerCustomerSuspension({ ownerId, request }: {
  ownerId: string;
  request: (path: string, action?: CustomerSuspensionAction) => Promise<ApiResult>;
}) {
  const heading = useId();
  const [target, setTarget] = useState("");
  const [reviewed, setReviewed] = useState<{id:string;path:string;state:CustomerSuspensionState}|null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const operation=useScopedOperation(()=>{setTarget("");setReviewed(null);setConfirmation(false);});
  const action=reviewed ? customerSuspensionAction(reviewed.state) : null;

  function inspect(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const path=customerSuspensionPath(target,ownerId);
    if (!path) {
      setReviewed(null);
      operation.setMessage("Enter a complete customer ID other than your own.");
      return;
    }
    const id=target.trim().toLowerCase();
    void operation.run(async ticket => {
      setReviewed(null);
      setConfirmation(false);
      operation.setMessage("Checking the selected customer.");
      let response:ApiResult|null=null;
      try { response=await request(path); } catch { /* fixed message only */ }
      if (!operation.current(ticket)) return;
      const state=response?.ok ? parseCustomerSuspension(response.data) : null;
      if (!state || state.state==="restored") {
        operation.setMessage(response && !response.ok && (response.status===401 || response.status===403)
          ? "Verify private owner access before checking customer state."
          : "Customer state could not be verified.");
        return;
      }
      setReviewed({id,path,state});
      operation.setMessage(state.state==="restricted_by_provider_or_conflict"
        ? "This account has a provider restriction or conflict. No change is available here."
        : state.state==="suspended" ? "An Identity-managed hold is active." : "No active Identity-managed hold.");
    });
  }

  function confirm() {
    if (!confirmation || !reviewed || !action || reviewed.path!==customerSuspensionPath(target,ownerId)) return;
    const selected=reviewed;
    void operation.run(async ticket=>{
      setReviewed(null);
      setTarget("");
      setConfirmation(false);
      operation.setMessage("Submitting the confirmed action.");
      let response:ApiResult|null=null;
      try { response=await request(selected.path,action); } catch { /* outcome is not confirmed */ }
      if (!operation.current(ticket)) return;
      const state=response?.ok ? parseCustomerSuspension(response.data) : null;
      if (!state || state.state!==(action.action==="suspend"?"suspended":"restored")) {
        operation.setMessage("The change could not be confirmed. Check customer state before taking another action.");
        return;
      }
      operation.setMessage(action.action==="suspend"
        ? "Customer suspended. Existing Identity sessions were revoked."
        : "Customer access restored. They must sign in again.");
    });
  }

  return <section aria-labelledby={heading} aria-busy={operation.busy}>
    <h2 id={heading}>Customer suspension</h2>
    <p>This is an audited access hold, not account deletion or billing cancellation.</p>
    <form onSubmit={inspect}>
      <label>Exact customer ID<input value={target} maxLength={36} autoComplete="off" spellCheck={false}
        disabled={operation.busy || confirmation}
        onChange={e=>{setTarget(e.target.value);setReviewed(null);setConfirmation(false);operation.setMessage("");}}/></label>
      <button disabled={operation.busy || confirmation}>Check customer state</button>
    </form>
    <p role="status">{operation.message}</p>
    {reviewed && <p>Checked customer: <code>{reviewed.id}</code></p>}
    {action && !confirmation && <button type="button" disabled={operation.busy} onClick={()=>setConfirmation(true)}>
      {action.action==="suspend"?"Review suspension":"Review restoration"}</button>}
    {action && confirmation && <fieldset>
      <legend>Confirm {action.action==="suspend"?"suspension":"restoration"} for {reviewed?.id}</legend>
      <p>{action.action==="suspend"?"Sign-in is blocked and existing sessions are revoked.":"This removes only the reviewed hold. The customer must sign in again."}</p>
      <button type="button" autoFocus onClick={()=>setConfirmation(false)}>Cancel action</button>
      <button type="button" onClick={confirm}>{action.action==="suspend"?"Confirm suspension":"Confirm restoration"}</button>
    </fieldset>}
  </section>;
}
