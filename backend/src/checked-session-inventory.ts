import { config } from "./config.js";
import { admin } from "./supabase.js";
import { refreshedSessionDecision } from "./refresh-session-guard.js";

export type CheckedSessionDecision = "active" | "revoked" | "expired" | "restricted" | "unavailable";

export async function checkedSessionInventory(user:string,session:string):Promise<CheckedSessionDecision> {
  const params = { p_user:user, p_session:session };
  if (config.IDENTITY_DATABASE_ACCESS_WINDOWS) {
    const { data,error } = await admin.rpc("identity_check_access_session_window",params)
      .abortSignal(AbortSignal.timeout(4_000));
    if (error) return "unavailable";
    return data==="active" || data==="revoked" || data==="expired" || data==="restricted" ? data : "unavailable";
  }
  const { data,error } = await admin.rpc("identity_session_active",params)
    .abortSignal(AbortSignal.timeout(4_000));
  return refreshedSessionDecision(data,Boolean(error));
}
