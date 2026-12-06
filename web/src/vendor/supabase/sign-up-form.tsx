// Derived from Supabase SignUpForm, Apache-2.0. Modified for Identity validation, callback, markup and session handling.
import { useState, type Ref } from 'react'
import { useLoginIntent } from '../../login-intent'
import { PasswordField } from './password-field'

import { registrationFeedback, type createIdentityAuth } from '../../identity-auth-client'
import { validateRegistration } from '../../validation'

export function SignUpForm({ auth, onSignIn, headingRef }: { auth: ReturnType<typeof createIdentityAuth>; onSignIn: () => void; headingRef?: Ref<HTMLHeadingElement> }) {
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
      const feedback = registrationFeedback(error)
      if (feedback !== "accepted") {
        setError(feedback === "wait" ? "Too many requests. Try again later."
          : feedback === "password" ? "Choose a stronger password."
          : "Registration unavailable. Try again later.")
        return
      }
      if (data?.session) {
        const { error: logoutError } = await auth.signOut('local')
        if (logoutError) throw logoutError
      }
      setPassword('')
      setRepeatPassword('')
      setSuccess(true)
    } catch {
      setError('Registration unavailable. Try again later.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <section>
      {success ? (
        <div role="status">
          <h2>Check your email</h2>
          <p>If eligible, you’ll receive a verification email with the next step.</p>
          <button type="button" disabled={busy} onClick={onSignIn}>Sign in</button>
        </div>
      ) : (
        <form onSubmit={handleSignUp}>
          <h2 ref={headingRef} tabIndex={-1}>Create a new account</h2>
          <label htmlFor="signup-email">Email</label>
          <input id="signup-email" name="username" type="email" autoComplete="username" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
          <PasswordField showStrength label="Password" name="new-password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} />
          <PasswordField label="Repeat password" name="confirm-password" autoComplete="new-password" required minLength={12} maxLength={128} value={repeatPassword} onChange={e => setRepeatPassword(e.target.value)} />
          {error && <p role="alert" className="error">{error}</p>}
          <button type="submit" disabled={busy}>{isLoading ? 'Creating an account...' : 'Sign up'}</button>
          <button type="button" disabled={busy} onClick={onSignIn}>Already have an account? Sign in</button>
        </form>
      )}
    </section>
  )
}
