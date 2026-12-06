import type { ErasureApproval } from "./admin-erasure-approval.js";
import type { Subscription } from "./hooks.js";

export interface AdministrativeErasureAdapter {
  // Must attest the operation-bound external freeze and cleanup receipts,
  // not merely the absence of a local customer mapping.
  verifyExternalFinality(approval: ErasureApproval): Promise<boolean>;
  listSubscriptions(subject: string): Promise<Subscription[]>;
  localReady(approval: ErasureApproval): Promise<boolean>;
  // A trusted provider adapter must hold the allocation fence through deletion
  // and consume the authorization atomically with the final provider mutation.
  // No default implementation is installed.
  finalizeUnderFence(approval: ErasureApproval): Promise<"deleted" | "refused" | "unknown">;
  confirmDeleted(subject: string): Promise<boolean>;
}
export type AdministrativeErasureResult =
  | {status:"deleted"}
  | {status:"blocked";reason:"expired"|"external_cleanup"|"billing"|"local_readiness"}
  | {status:"unconfirmed"};

/** No destructive retries, no automatic removal of the existing database freeze.
 * A provider exception or uncertain outcome requires operator reconciliation. */
export async function executeAdministrativeErasure(
  approval: ErasureApproval,
  adapter: AdministrativeErasureAdapter,
  now: () => number = Date.now,
): Promise<AdministrativeErasureResult> {
  const valid = () => {
    const t=now(),start=Date.parse(approval.issuedAt),end=Date.parse(approval.expiresAt);
    return Number.isSafeInteger(t) && start<=t && end>t && end-start<=900000 &&
      approval.subjectId!==approval.requesterId;
  };
  try {
    if (!valid()) return {status:"blocked",reason:"expired"};
    if (await adapter.verifyExternalFinality(approval)!==true)
      return {status:"blocked",reason:"external_cleanup"};
    const subscriptions=await adapter.listSubscriptions(approval.subjectId);
    const t=now();
    if (!Array.isArray(subscriptions) || subscriptions.some(s =>
      !s || s.status!=="cancelled" ||
      (s.accessUntil!==null && (typeof s.accessUntil!=="string" ||
        !Number.isFinite(Date.parse(s.accessUntil)) || Date.parse(s.accessUntil)>t))))
      return {status:"blocked",reason:"billing"};
    if (await adapter.localReady(approval)!==true)
      return {status:"blocked",reason:"local_readiness"};
    if (!valid()) return {status:"blocked",reason:"expired"};
    if (await adapter.finalizeUnderFence(approval)!=="deleted")
      return {status:"unconfirmed"};
    return await adapter.confirmDeleted(approval.subjectId)===true
      ? {status:"deleted"} : {status:"unconfirmed"};
  } catch {
    return {status:"unconfirmed"};
  }
}
