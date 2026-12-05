const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type WaitlistDecision = "approve" | "decline";
export type WaitlistDecisionRequest =
  { decision: "approve"; confirmation: "APPROVE_24_HOURS" } |
  { decision: "decline"; confirmation: "DECLINE" };

export function waitlistDecisionRequest(id: string, decision: WaitlistDecision):
    { path: string; body: WaitlistDecisionRequest } | null {
  if (!uuid.test(id)) return null;
  const path = "/owner/signup-waitlist/" + id + "/decision";
  return decision === "approve" ? { path, body: { decision, confirmation: "APPROVE_24_HOURS" } }
    : decision === "decline" ? { path, body: { decision, confirmation: "DECLINE" } } : null;
}

export function verifiedWaitlistDecision(data: unknown, decision: WaitlistDecision): boolean {
  return data !== null && typeof data === "object" && !Array.isArray(data) &&
    Object.keys(data).length === 1 && Object.hasOwn(data,"decision") &&
    (data as Record<string,unknown>).decision === (decision === "approve" ? "approved" : "declined");
}
