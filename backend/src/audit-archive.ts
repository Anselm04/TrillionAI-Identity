import { z } from "zod";
import { auditCheckpointAnchor, auditCheckpointTrust, verifyAuditCheckpoint } from "./audit-checkpoint.js";

export const auditArchiveTarget = auditCheckpointTrust.pick({ issuer: true }).extend({
  pageCount: z.number().int().min(1).max(64),
  terminal: auditCheckpointAnchor,
});
type Page = { checkpoint: Buffer; signature: Buffer; events: Buffer };

/** Restore evidence against a terminal commitment retained outside the archive.
 * Archive files never supply the trust root, starting or ending anchor. */
export async function verifyAuditArchive(
  expectedStart: unknown,
  expectedTarget: unknown,
  loadPage: (number: number) => Promise<Page>,
) {
  const start = auditCheckpointTrust.parse(expectedStart);
  const target = auditArchiveTarget.parse(expectedTarget);
  if (start.issuer !== target.issuer ||
      BigInt(target.terminal.lastEventId) <= BigInt(start.anchor?.lastEventId ?? "0")) {
    throw Error("Audit archive target does not follow the trusted start.");
  }
  let anchor = start.anchor;
  let eventCount = 0;
  for (let i = 1; i <= target.pageCount; i += 1) {
    const page = await loadPage(i);
    const checked = verifyAuditCheckpoint(page.checkpoint, page.signature, page.events, { ...start, anchor });
    anchor = { checkpointSha256: checked.checkpointSha256, lastEventId: checked.lastEventId };
    eventCount += checked.eventCount;
  }
  if (anchor?.checkpointSha256 !== target.terminal.checkpointSha256 ||
      anchor.lastEventId !== target.terminal.lastEventId) {
    throw Error("Restored audit archive does not reach the trusted terminal.");
  }
  return { ...anchor, eventCount, pageCount: target.pageCount };
}
