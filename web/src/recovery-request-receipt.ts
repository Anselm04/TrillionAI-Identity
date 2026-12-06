/** Do not make an address-specific mail cooldown distinguishable from a
 * normally handled public request. Supabase still owns rate enforcement. */
export function neutralRecoveryRequest(error: { status?: number } | null): boolean {
  return error === null || error.status === 404 || error.status === 429;
}
