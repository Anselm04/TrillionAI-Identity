import { createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";

export const auditCheckpointLimits = { checkpoint: 4096, export: 4 * 1024 * 1024, events: 10_000 } as const;
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const eventId = z.string().regex(/^(0|[1-9][0-9]{0,18})$/)
  .refine(value => BigInt(value) <= 9223372036854775807n);
const provider = z.string().max(2048).refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.pathname === "/auth/v1" &&
      value === url.origin + url.pathname;
  } catch {
    return false;
  }
});
const manifest = z.tuple([
  z.literal("trillionai.identity.audit-checkpoint.v1"),
  provider, sha256.nullable(), eventId, eventId,
  z.number().int().min(1).max(auditCheckpointLimits.events), sha256,
]);
export const auditCheckpointTrust = z.object({
  issuer: provider,
  publicKeyPem: z.string().max(2048),
  anchor: z.object({ checkpointSha256: sha256, lastEventId: eventId }).strict().nullable(),
}).strict();
const event = z.object({ id: eventId, action: z.string().min(1).max(128) });
const digest = (value: Buffer) => createHash("sha256").update(value).digest("hex");
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Check an independently witnessed export, not capture completeness. The
 * signer, issuer and prior checkpoint must come from the operator's retained
 * trust, not from the export bundle. No provider or database calls. */
export function verifyAuditCheckpoint(
  checkpoint: Buffer, signature: Buffer, events: Buffer,
  expected: z.infer<typeof auditCheckpointTrust>,
): { checkpointSha256: string; lastEventId: string; eventCount: number } {
  if (!checkpoint.length || checkpoint.length > auditCheckpointLimits.checkpoint ||
      !events.length || events.length > auditCheckpointLimits.export || signature.length !== 64) {
    throw Error("Invalid audit checkpoint, signature or export size.");
  }
  const trust = auditCheckpointTrust.parse(expected);
  const key = createPublicKey(trust.publicKeyPem);
  if (key.asymmetricKeyType !== "ed25519" || !verify(null, checkpoint, key, signature)) {
    throw Error("Audit checkpoint signature is not from the trusted witness.");
  }
  const rawManifest = utf8.decode(checkpoint);
  const parsed = manifest.parse(JSON.parse(rawManifest));
  if (JSON.stringify(parsed) !== rawManifest) throw Error("Audit checkpoint is not canonical.");
  const [, issuer, predecessor, after, last, count, eventDigest] = parsed;
  if (issuer !== trust.issuer) throw Error("Audit checkpoint issuer does not match.");
  if (predecessor !== (trust.anchor?.checkpointSha256 ?? null) ||
      after !== (trust.anchor?.lastEventId ?? "0")) {
    throw Error("Audit checkpoint predecessor does not match retained trust.");
  }
  if (digest(events) !== eventDigest) throw Error("Audit export digest does not match.");
  const rows = event.array().min(1).max(auditCheckpointLimits.events).parse(JSON.parse(utf8.decode(events)));
  let previous = BigInt(after);
  for (const row of rows) {
    const id = BigInt(row.id);
    if (id <= previous) throw Error("Audit export event IDs are not strictly increasing.");
    previous = id;
  }
  if (rows.length !== count || previous !== BigInt(last)) throw Error("Audit export boundary does not match.");
  return { checkpointSha256: digest(checkpoint), lastEventId: last, eventCount: count };
}
