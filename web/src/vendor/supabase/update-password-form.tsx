// Derived from Supabase UpdatePasswordForm, Apache-2.0. Modified for validation and global session revocation.
import { useState } from 'react'
import { PasswordField } from './password-field'
import { validateNewPassword } from '../../validation'

import type { PasswordRecovery } from '../../identity-auth-client'

export function UpdatePasswordForm({ recovery, onComplete }: { recovery: PasswordRecovery; onComplete: () => void }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [updated, setUpdated] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return
    const validation = updated ? null : validateNewPassword(password, confirmation)
    if (validation) {
      setError(validation)
      return
    }
    setIsLoading(true)
    setError(null)

    try {
      if (!updated) {
        await recovery.updatePassword(password, confirmation)
        setUpdated(true)
        setPassword('')
        setConfirmation('')
      }
      await recovery.revokeSessions()
      onComplete()
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : 'An error occurred')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <form onSubmit={handleForgotPassword}>
      <h2>Reset your password</h2>
      {!updated && <>
        <PasswordField showStrength label="New password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} />
        <PasswordField label="Confirm password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmation} onChange={e => setConfirmation(e.target.value)} />
      </>}
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={isLoading}>{isLoading ? 'Saving...' : updated ? 'Retry sign out' : 'Save new password'}</button>
    </form>
  )
}
