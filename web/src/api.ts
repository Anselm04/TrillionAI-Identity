import { supabase } from "./supabase";
import { sameClientSession, type ClientSessionSnapshot } from "./session-continuity";
import { IdentityApiDeadlineExceeded, identityApiDeadlineMessage, readIdentityApiResponse } from "./api-deadline";
import { acceptedPasswordlessEmailReceipt } from "./passwordless-email-request-result";
const apiUrl = import.meta.env.VITE_IDENTITY_API_URL ?? "http://localhost:3000";
function endpoint(path: string): URL {
  const base = new URL(apiUrl);
  if (base.protocol !== "https:" && !(base.protocol === "http:" && ["localhost","127.0.0.1","[::1]"].includes(base.hostname))) {
    throw new Error("Identity API requires HTTPS");
  }
  if (base.username || base.password || base.search || base.hash || !/^\/(?![\/\\])/.test(path)) throw new Error("Invalid API endpoint");
  const target = new URL(path, base.origin);
  if (target.origin !== base.origin) throw new Error("Cross-origin API path");
  return target;
}
export type ApiResult<T=unknown> = { ok: true; data: T; status?: number } | { ok: false; status: number; error: string; data?: unknown; timedOut?: true };
export async function api<T=unknown>(path: string, method="GET", body?: unknown,
  expectedSession?: ClientSessionSnapshot): Promise<ApiResult<T>> {
  try {
    const { data: session } = await supabase.auth.getSession();
    if (!session.session?.access_token) return { ok: false, status: 401, error: "Please sign in" };
    if (expectedSession && !sameClientSession(expectedSession, session.session)) {
      return { ok: false, status: 401, error: "Session changed. Please retry." };
    }
    const { response, data } = await readIdentityApiResponse(endpoint(path), {
      redirect: "error",
      cache: "no-store",
      method,
      headers: { Authorization: `Bearer ${session.session.access_token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    // The network response may finish after logout/login or account switching.
    // Supabase owns token refresh; allow rotation within the same session only.
    const { data: latest } = await supabase.auth.getSession();
    if (!sameClientSession(session.session, latest.session)) {
      return { ok: false, status: 401, error: "Session changed. Please retry." };
    }
    if (!response.ok) {
      const error = typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
        ? data.error : "Request failed";
      return { ok: false, status: response.status, error, data };
    }
    return { ok: true, data: data as T, status: response.status };
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof IdentityApiDeadlineExceeded
      ? identityApiDeadlineMessage(method) : "Cannot reach the Identity server" };
  }
}
export async function publicPost(path:string, body:unknown):Promise<ApiResult> {
  const emailCode = path === "/auth/passwordless/email";
  const waitlist = path === "/auth/waitlist";
  if (!emailCode && !waitlist) return {ok:false,status:400,error:"Unsupported public API path"};
  try {
    const {response: res,data}=await readIdentityApiResponse(endpoint(path),{
      redirect:"error",cache:"no-store",method:"POST",credentials:"omit",
      headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
    },20_000);
    const error = typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
      ? data.error : "Request failed";
    if (acceptedPasswordlessEmailReceipt(res.status,data)) return {ok:true,data};
    return res.ok ? {ok:false,status:0,error:emailCode?"Email delivery unavailable.":"Waitlist requests are unavailable."} : {ok:false,status:res.status,error};
  } catch (error) {
    if (error instanceof IdentityApiDeadlineExceeded) {
      return {ok:false,status:0,timedOut:true,error:emailCode?"Email delivery could not be confirmed.":"Waitlist request could not be confirmed."};
    }
    return {ok:false,status:0,error:"Cannot reach the Identity server"};
  }
}
