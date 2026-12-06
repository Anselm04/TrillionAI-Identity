function receipt(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

export function confirmedAccountMutation(action: "password" | "delete" | "recovery", value: unknown): boolean {
  const body = receipt(value);
  if (!body) return false;
  switch (action) {
    case "password":
      return body.updated === true && body.signedOut === true;
    case "delete":
      return body.deleted === true;
    case "recovery":
      return body.requested === true;
  }
}

export function confirmedSubscriptionAccess(value: unknown): { accessUntil: string | null } | null {
  const body = receipt(value);
  if (!body || body.cancelled !== true) return null;
  const accessUntil = body.accessUntil;
  return accessUntil === null || (typeof accessUntil === "string" && Number.isFinite(Date.parse(accessUntil)))
    ? { accessUntil } : null;
}
