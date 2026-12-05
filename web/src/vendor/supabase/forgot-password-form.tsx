// Derived from Supabase ForgotPasswordForm (Apache-2.0). See NOTICE.md.
import { useState, type FormEvent, type Ref } from 'react'
import type { createIdentityAuth } from '../../identity-auth-client'
import { neutralRecoveryRequest } from '../../recovery-request-receipt'

type Props = {
  auth: ReturnType<typeof createIdentityAuth>
  mode: 'forgot' | 'resend'
  headingRef?: Ref<HTMLHeadingElement>
}

export function RecoveryEmailForm({ auth, mode, headingRef }: Props) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const handleForgotPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (isLoading) return
    setIsLoading(true)
    setError(null)
    setSuccess(false)
    try {
      const { error } = mode === 'forgot'
        ? await auth.requestRecovery(email)
        : await auth.resendVerification(email)
      if (!neutralRecoveryRequest(error)) throw error
      setSuccess(true)
    } catch {
      setError('Email delivery could not be confirmed. Check your inbox before trying again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <form onSubmit={handleForgotPassword}>
      <h2 ref={headingRef} tabIndex={-1}>
        {mode === 'forgot' ? 'Reset your password' : 'Resend verification email'}
      </h2>
      <label>Email
        <input type="email" autoComplete="email" required maxLength={254}
          value={email} onChange={event => setEmail(event.target.value)}/>
      </label>
      <button disabled={isLoading}>{mode === 'forgot' ? 'Send recovery link' : 'Resend verification'}</button>
      {success && <p role="status">If this address is eligible, check your email. If nothing arrives, try again later.</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
