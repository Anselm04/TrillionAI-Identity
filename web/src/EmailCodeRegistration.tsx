import { IdentityStatus } from "./IdentityStatus";
import { captchaFields, type RequestIdentityCaptcha } from "./captcha";
import { useRef, useState } from "react";
import { useLoginIntent } from "./login-intent";
import type { SupabaseClient } from "@supabase/supabase-js";
import { passwordlessEmailRequestFeedback, type PasswordlessEmailRequestResult } from "./passwordless-email-request-result";
import { verifyEmailSignInCode } from "./verify-email-sign-in-code";

export type RequestEmailRegistrationCode = (input: {
  email: string;
  captchaToken?: string;
}) => Promise<PasswordlessEmailRequestResult>;

export function EmailCodeRegistration({ auth, requestEmailRegistrationCode, requestCaptcha }: {
  auth: SupabaseClient["auth"];
  requestEmailRegistrationCode: RequestEmailRegistrationCode;
  requestCaptcha?: RequestIdentityCaptcha;
}) {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const running = useRef(false);
  const intent = useLoginIntent();
  const disabled = busy || Boolean(intent?.active);

  async function requestCode() {
    if (running.current || intent?.active) return;
    running.current = true;
    setBusy(true);
    setMessage("");
    const address = email.trim().toLowerCase();
    try {
      const result = await requestEmailRegistrationCode({
        email: address,
        ...await captchaFields(requestCaptcha, "sign-up"),
      });
      const feedback = passwordlessEmailRequestFeedback(result, "registration");
      if (feedback.allowCode) setSent(address);
      setMessage(feedback.message);
    } catch {
      setMessage("Email delivery unavailable.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function verify() {
    if (!sent || running.current || intent?.active) return;
    const address = sent;
    if (intent) await intent.run("email-code", () => finishVerification(address));
    else await finishVerification(address);
  }

  async function finishVerification(address: string) {
    running.current = true;
    setBusy(true);
    setMessage("");
    try {
      const failure = await verifyEmailSignInCode(auth, address, token);
      if (failure) { setMessage(failure); return; }
      setToken("");
      setSent(null);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return <section>
    <h2>Register with an email code</h2>
    <form onSubmit={event => { event.preventDefault(); void requestCode(); }}>
      <label>Email<input id="registration-email" type="email" autoComplete="email" required maxLength={254} disabled={disabled} value={email} onChange={event => { setEmail(event.target.value); setSent(null); setToken(""); }}/></label>
      <button disabled={disabled}>Email me a registration code</button>
    </form>
    {sent && <form onSubmit={event => { event.preventDefault(); void verify(); }}>
      <label>Email code<input value={token} onChange={event => setToken(event.target.value)} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,10}" required disabled={disabled}/></label>
      <button disabled={disabled}>Verify registration code</button>
      <button type="button" disabled={disabled} onClick={() => void requestCode()}>Resend registration code</button>
    </form>}
    <IdentityStatus message={message}/>
  </section>;
}
