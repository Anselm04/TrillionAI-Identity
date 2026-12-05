import type { ApiResult } from "./api";

export function signupWaitlistRequest(address: string, confirmedContact: boolean) {
  const email = address.trim().toLowerCase();
  if (!confirmedContact || email.length > 254 || !/^[!-~]+$/.test(email) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return {email,request_invite_contact:true} as const;
}

export function signupWaitlistFeedback(result: ApiResult): {clear: boolean; message: string} {
  if (result.ok) return {clear:true,message:"If eligible, your waitlist request may be reviewed."};
  if (result.status === 429) return {clear:false,message:"Too many requests. Try again later."};
  if (result.timedOut) return {clear:false,message:"We couldn’t confirm your request. It wasn’t retried."};
  return {clear:false,message:"Waitlist requests are unavailable. Try again later."};
}
