/** Keep the live region mounted before its first message is available. */
export function IdentityStatus({ message, className }: { message: string; className?: string }) {
  return <div role="status" aria-atomic="true">{message ? <p className={className}>{message}</p> : null}</div>;
}
