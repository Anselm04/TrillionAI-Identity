import { useState, type FormEvent } from "react";
import { useLoginIntent } from "./login-intent";
import { emailLinkSettings, supabase } from "./supabase";

export function EmailLinkSignIn() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const intent = useLoginIntent();
  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!emailLinkSettings || !intent || intent.active) return;
    const { callbackUrl } = emailLinkSettings;
    await intent.run("email-link", async () => {
      setMessage("");
      try {
        const before = await supabase.auth.getSession();
        if (before.error || before.data.session) return;
        const { data, error } = await supabase.auth.signInWithOtp({
          email: email.trim().toLowerCase(),
          options: { shouldCreateUser: false, emailRedirectTo: callbackUrl },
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
  return <section aria-label="Email link sign-in">
    <form onSubmit={request}>
      <label>Email for sign-in link<input value={email} type="email" autoComplete="email" required maxLength={254}
        disabled={Boolean(intent?.active)} onChange={event => setEmail(event.target.value)}/></label>
      <button disabled={Boolean(intent?.active)}>Send sign-in link</button>
    </form>
    {message && <p role="status">{message}</p>}
  </section>;
}
