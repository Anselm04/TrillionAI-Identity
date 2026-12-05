import type { ApiResult } from "./api";

/** The endpoint's HTTP acknowledgement never proves account existence or delivery. */
export function acceptedPasswordlessEmailReceipt(status: number, data: unknown): boolean {
  return status === 202 && typeof data === "object" && data !== null &&
    "message" in data && typeof data.message === "string" && data.message.trim().length > 0;
}

export function passwordlessEmailRequestFeedback(result: ApiResult): { allowCode: boolean; message: string } {
  if (result.ok) return {allowCode:true,message:"If eligible, check your email for the sign-in code."};
  if (result.status === 429) return {allowCode:false,message:"Too many requests. Try again later."};
  if (result.status === 0 && result.timedOut) {
    return {allowCode:true,message:"Email delivery could not be confirmed. If a code arrives, enter it below."};
  }
  return {allowCode:false,message:"Email delivery unavailable. Try again later."};
}
