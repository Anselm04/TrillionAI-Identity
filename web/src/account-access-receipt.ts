export type AccountAccessProfile = {
  id: string;
  email: string;
  role: "customer" | "admin" | "owner";
  mfa_enabled: boolean;
};
type AccountAccess =
  | {kind:"profile";profile:AccountAccessProfile}
  | {kind:"mfa";factorId:string};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function readAccountAccess(value: unknown, expectedId: string): AccountAccess | null {
  if (!value || typeof value!=="object" || Array.isArray(value)) return null;
  const row=value as Record<string,unknown>;
  const keys=Object.keys(row);
  if (row.mfa_required === true && typeof row.mfa_factor_id==="string" &&
      row.mfa_factor_id.length===36 && uuid.test(row.mfa_factor_id) && keys.length===2) {
    return {kind:"mfa",factorId:row.mfa_factor_id};
  }
  if (keys.length!==4 || row.id!==expectedId || typeof row.email!=="string" ||
      (row.role!=="customer" && row.role!=="admin" && row.role!=="owner") ||
      typeof row.mfa_enabled!=="boolean") return null;
  return {kind:"profile",profile:{id:expectedId,email:row.email,role:row.role,mfa_enabled:row.mfa_enabled}};
}
