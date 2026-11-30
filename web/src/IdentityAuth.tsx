import { useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createIdentityAuth } from "./identity-auth-client";
import { LoginForm } from "./vendor/supabase/login-form";
import { SignUpForm } from "./vendor/supabase/sign-up-form";
import { RecoveryEmailForm } from "./vendor/supabase/forgot-password-form";
export { UpdatePasswordForm as IdentityPasswordRecovery } from "./vendor/supabase/update-password-form";

const labels = {
  login: "Sign in",
  signup: "Create account",
  forgot: "Forgot password",
  resend: "Resend verification",
};

export function IdentityAuth({ supabase, verificationUrl, recoveryUrl, passwordless }: {
  supabase: SupabaseClient;
  verificationUrl: string;
  recoveryUrl: string;
  passwordless?: ReactNode;
}) {
  const [page, setPage] = useState<keyof typeof labels>("login");
  const auth = createIdentityAuth({ supabase, verificationUrl, recoveryUrl });

  return <>
    <nav className="tabs" aria-label="Account authentication">
      {(Object.keys(labels) as Array<keyof typeof labels>).map(key =>
        <button type="button" key={key} aria-pressed={page === key}
          className={page === key ? "" : "secondary"} onClick={() => setPage(key)}>
          {labels[key]}
        </button>
      )}
    </nav>
    {page === "login" ? <>
      <LoginForm auth={auth} onForgot={() => setPage("forgot")} onSignUp={() => setPage("signup")}/>
      {passwordless}
    </> : page === "signup" ?
      <SignUpForm auth={auth} onSignIn={() => setPage("login")}/> :
      <RecoveryEmailForm key={page} mode={page} auth={auth}/>}
  </>;
}
