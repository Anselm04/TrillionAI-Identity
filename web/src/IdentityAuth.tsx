import { IdentityStatus } from "./IdentityStatus";
import type { RequestIdentityCaptcha } from "./captcha";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { LoginIntentContext, useLoginIntentProvider } from "./login-intent";
import { passkeyBrowserEnabled, signInWithConfiguredPasskey } from "./passkey-context";
import { createIdentityAuth } from "./identity-auth-client";
import { LoginForm } from "./vendor/supabase/login-form";
import { SignUpForm } from "./vendor/supabase/sign-up-form";
import { RecoveryEmailForm } from "./vendor/supabase/forgot-password-form";
import { EmailCodeRegistration, type RequestEmailRegistrationCode } from "./EmailCodeRegistration";
export type { RequestEmailRegistrationCode } from "./EmailCodeRegistration";
export { UpdatePasswordForm as IdentityPasswordRecovery } from "./vendor/supabase/update-password-form";

const labels = {
  login: "Sign in",
  signup: "Create account",
  forgot: "Forgot password",
  resend: "Resend verification",
};

export function IdentityAuth({ supabase, verificationUrl, recoveryUrl, passwordless, signupWaitlist, passkeyOrigin, browserSessionPreference, requestCaptcha, requestEmailRegistrationCode, onPasswordSignIn }: {
  supabase: SupabaseClient;
  verificationUrl: string;
  recoveryUrl: string;
  passwordless?: ReactNode;
  signupWaitlist?: ReactNode;
  requestCaptcha?: RequestIdentityCaptcha;
  requestEmailRegistrationCode?: RequestEmailRegistrationCode;
  passkeyOrigin?: string;
  browserSessionPreference?: ReactNode;
  onPasswordSignIn?: (session: Session) => void;
}) {
  const [page, setPage] = useState<keyof typeof labels>("login");
  const heading = useRef<HTMLHeadingElement>(null);
  const restoreHeadingFocus = useRef(false);
  useEffect(() => {
    if (!restoreHeadingFocus.current) return;
    restoreHeadingFocus.current = false;
    heading.current?.focus();
  }, [page]);
  function selectPage(next: keyof typeof labels, replaceFocusedControl = false) {
    if (next === page) return;
    restoreHeadingFocus.current = replaceFocusedControl;
    setPage(next);
  }
  const auth = createIdentityAuth({ supabase, verificationUrl, recoveryUrl, requestCaptcha });

  const intent = useLoginIntentProvider();
  const [passkeyMessage, setPasskeyMessage] = useState("");
  const passkeysAllowed = typeof window !== "undefined" && passkeyBrowserEnabled(passkeyOrigin, {
    origin: window.location.origin,
    isSecureContext: window.isSecureContext,
    hasPublicKeyCredential: typeof window.PublicKeyCredential === "function",
    hasCredentialCreate: typeof window.navigator.credentials?.create === "function",
    hasCredentialGet: typeof window.navigator.credentials?.get === "function",
  });
  const { cancelPasskey } = intent;
  useEffect(() => {
    if (!passkeysAllowed) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session || event === "SIGNED_OUT") cancelPasskey();
    });
    return () => data.subscription.unsubscribe();
  }, [supabase, passkeysAllowed, cancelPasskey]);
  async function signInWithPasskey() {
    if (!passkeysAllowed) return;
    await intent.run("passkey", async signal => {
      setPasskeyMessage("");
      const outcome = await signInWithConfiguredPasskey(supabase.auth, signal, requestCaptcha);
      if (outcome === "try-later") setPasskeyMessage("Too many sign-in attempts. Try again later.");
      if (outcome === "unavailable") setPasskeyMessage("Could not sign in with a passkey. Use another sign-in method or try again.");
    });
  }

  return <LoginIntentContext.Provider value={intent}>
    <nav className="tabs" aria-label="Account authentication">
      {(Object.keys(labels) as Array<keyof typeof labels>).map(key =>
        <button type="button" key={key} disabled={intent.active !== null} aria-pressed={page === key}
          className={page === key ? "" : "secondary"} onClick={() => selectPage(key)}>
          {labels[key]}
        </button>
      )}
    </nav>
    {page === "login" ? <>
      {browserSessionPreference}
      <LoginForm auth={auth} onPasswordSignIn={onPasswordSignIn} headingRef={heading} onForgot={() => selectPage("forgot", true)} onSignUp={() => selectPage("signup", true)}/>
      {passkeysAllowed && <section aria-label="Passkey sign-in">
        <button type="button" disabled={intent.active !== null} onClick={() => void signInWithPasskey()}>Sign in with a passkey</button>
        {intent.active === "passkey" && <button type="button" onClick={intent.cancelPasskey}>Cancel passkey prompt</button>}
        <IdentityStatus message={passkeyMessage}/>
      </section>}
      {passwordless}
    </> : page === "signup" ?
      <><SignUpForm auth={auth} headingRef={heading} onSignIn={() => selectPage("login", true)}/>
        {requestEmailRegistrationCode && <EmailCodeRegistration auth={supabase.auth}
          requestEmailRegistrationCode={requestEmailRegistrationCode} requestCaptcha={requestCaptcha}/>}
        {signupWaitlist}</> :
      <RecoveryEmailForm key={page} mode={page} auth={auth} headingRef={heading}/>}
  </LoginIntentContext.Provider>;
}
