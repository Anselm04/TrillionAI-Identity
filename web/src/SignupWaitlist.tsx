import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { publicPost, type ApiResult } from "./api";
import { AccountOperationGate } from "./account-operation-gate";
import { signupWaitlistFeedback, signupWaitlistRequest } from "./signup-waitlist-request";

type Request = NonNullable<ReturnType<typeof signupWaitlistRequest>>;
const submitWaitlist = (request: Request) => publicPost("/auth/waitlist", request);

export function SignupWaitlist({ submit = submitWaitlist }: {
  submit?: (request: Request) => Promise<ApiResult>;
}) {
  const title = useId();
  const hint = useId();
  const gate = useRef(new AccountOperationGate()).current;
  useEffect(() => () => gate.invalidate(), [gate]);
  const [email,setEmail] = useState("");
  const [contact,setContact] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = signupWaitlistRequest(email, contact);
    if (!data) {
      setMessage("Enter a complete email address and confirm your contact request.");
      return;
    }
    const ticket = gate.begin();
    if (ticket === null) return;
    setBusy(true);
    setMessage("Submitting your request.");
    try {
      const result = await submit(data);
      if (!gate.current(ticket)) return;
      const feedback = signupWaitlistFeedback(result);
      if (feedback.clear) { setEmail(""); setContact(false); }
      setMessage(feedback.message);
    } catch {
      if (gate.current(ticket)) setMessage("Waitlist requests are unavailable. Try again later.");
    } finally {
      if (gate.finish(ticket)) setBusy(false);
    }
  }

  return <section aria-labelledby={title}>
    <h3 id={title}>Request a signup invite</h3>
    <p id={hint}>This is a request for review, not an account or an invitation.</p>
    <form onSubmit={event => void request(event)} aria-busy={busy} aria-describedby={hint}>
      <label>Email for a signup invite
        <input type="email" autoComplete="email" maxLength={254} value={email}
          onChange={event => setEmail(event.target.value)} required disabled={busy}/>
      </label>
      <label><input type="checkbox" checked={contact}
        onChange={event => setContact(event.target.checked)} required disabled={busy}/>
        I ask to be contacted at this email about a signup invite.
      </label>
      <button disabled={busy}>Request invite</button>
    </form>
    <p role="status">{message}</p>
  </section>;
}
