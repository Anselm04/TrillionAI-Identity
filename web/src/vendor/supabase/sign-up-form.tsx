// Derived from Supabase SignUpForm, Apache-2.0. Modified for Identity validation, callback, markup and session handling.
import { useState } from 'react'
import { useLoginIntent } from '../../login-intent'
import { PasswordField } from './password-field'

import type { createIdentityAuth } from '../../identity-auth-client'
import { validateRegistration } from '../../validation'

export function SignUpForm({ auth, onSignIn }: { auth: ReturnType<typeof createIdentityAuth>; onSignIn: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeatPassword, setRepeatPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const intent = useLoginIntent()
  const busy = isLoading || Boolean(intent?.active)

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (busy) return
    const validationError = validateRegistration(email, password, repeatPassword)
    if (validationError) {
      setError(validationError)
      return
    }
    if (intent) await intent.run("signup", signUp)
    else await signUp()
  }

  async function signUp() {
    setIsLoading(true)

    try {
      const { data, error } = await auth.signUp(email, password)
      if (error) throw error
      if (data.session) {
        const { error: logoutError } = await auth.signOut('local')
        if (logoutError) throw logoutError
      }
      setPassword('')
      setRepeatPassword('')
      setSuccess(true)
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : 'An error occurred')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <section>
      {success ? (
        <div role="status">
          <h2>Thank you for signing up!</h2>
          <p>Check your email to confirm your account before signing in.</p>
          <button type="button" disabled={busy} onClick={onSignIn}>Sign in</button>
        </div>
      ) : (
        <form onSubmit={handleSignUp}>
          <h2>Create a new account</h2>
          <label htmlFor="signup-email">Email</label>
          <input id="signup-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
          <PasswordField showStrength label="Password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} />
          <PasswordField label="Repeat password" autoComplete="new-password" required minLength={12} maxLength={128} value={repeatPassword} onChange={e => setRepeatPassword(e.target.value)} />
          {error && <p role="alert" className="error">{error}</p>}
          <button type="submit" disabled={busy}>{isLoading ? 'Creating an account...' : 'Sign up'}</button>
          <button type="button" disabled={busy} onClick={onSignIn}>Already have an account? Sign in</button>
        </form>
      )}
    </section>
  )
}
