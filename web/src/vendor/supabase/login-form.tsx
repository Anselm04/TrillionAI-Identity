// Derived from Supabase LoginForm, Apache-2.0. Modified for shared client, native markup and server-gated navigation.
import { useState, type Ref } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useLoginIntent } from '../../login-intent'
import { PasswordField } from './password-field'

import { passwordSignInMessage, type createIdentityAuth } from '../../identity-auth-client'

export function LoginForm({ auth, onForgot, onSignUp, headingRef, onPasswordSignIn }: { auth: ReturnType<typeof createIdentityAuth>; onForgot: () => void; onSignUp: () => void; headingRef?: Ref<HTMLHeadingElement>; onPasswordSignIn?: (session: Session) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const intent = useLoginIntent()
  const busy = isLoading || Boolean(intent?.active)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (intent) await intent.run("password", signIn)
    else await signIn()
  }

  async function signIn() {
    setIsLoading(true)
    setError(null)

    try {
      const { data, error } = await auth.signIn(email, password)
      if (error) throw error
      setPassword('')
      if (data.session) onPasswordSignIn?.(data.session)
      // Parent verifies server authorization and MFA before redirecting.
    } catch (error: unknown) {
      setError(passwordSignInMessage(error))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <form onSubmit={handleLogin}>
      <h2 ref={headingRef} tabIndex={-1}>Sign in</h2>
      <label htmlFor="login-email">Email</label>
      <input id="login-email" name="username" type="email" autoComplete="username" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
      <PasswordField label="Password" name="password" autoComplete="current-password" required maxLength={128} value={password} onChange={e => setPassword(e.target.value)} />
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={busy}>{isLoading ? 'Signing in...' : 'Sign in'}</button>
      <button type="button" disabled={busy} onClick={onForgot}>Forgot your password?</button>
      <button type="button" disabled={busy} onClick={onSignUp}>Create account</button>
    </form>
  )
}
