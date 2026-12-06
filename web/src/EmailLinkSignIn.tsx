import { IdentityStatus } from "./IdentityStatus";
import { captchaFields, type RequestIdentityCaptcha } from "./captcha";
import { useState, type FormEvent } from "react";
import { useLoginIntent } from "./login-intent";
import { browserSessionPolicy, emailLinkSettings, supabase } from "./supabase";

export function EmailLinkSignIn({requestCaptcha}: {requestCaptcha?: RequestIdentityCaptcha} = {}) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const intent = useLoginIntent();
  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!emailLinkSettings || browserSessionPolicy.mode === "memory" || !intent || intent.active) return;
    const { callbackUrl } = emailLinkSettings;
    await intent.run("email-link", async () => {
      setMessage("");
      try {
        const proof = await captchaFields(requestCaptcha, "email-link");
        const before = await supabase.auth.getSession();
        if (before.error || before.data.session) return;
        const { data, error } = await supabase.auth.signInWithOtp({
          email: email.trim().toLowerCase(),
          options: { shouldCreateUser: false, emailRedirectTo: callbackUrl, ...proof },
        });
        if (error || data?.session) {
          setMessage(error?.status === 429 ? "Too many requests. Try again later." : "Email link unavailable. Try another sign-in method.");
          return;
        }
        setMessage("If eligible, check your email. Open the link in this same browser.");
      } catch {
        setMessage("Email link unavailable. Try another sign-in method.");
      }
    });
  }
  if (!emailLinkSettings) return null;
  if (browserSessionPolicy.mode === "memory") return <p role="status">Email links require browser session storage. Use another sign-in method.</p>;
  return <section aria-label="Email link sign-in">
    <form onSubmit={request}>
      <label>Email for sign-in link<input value={email} type="email" autoComplete="email" required maxLength={254}
        disabled={Boolean(intent?.active)} onChange={event => setEmail(event.target.value)}/></label>
      <button disabled={Boolean(intent?.active)}>Send sign-in link</button>
    </form>
    <IdentityStatus message={message}/>
  </section>;
}
