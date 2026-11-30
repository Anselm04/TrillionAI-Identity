import { createHash, createPublicKey, verify } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { z } from "zod";

const product = z.string().regex(/^[a-z][a-z0-9_-]{0,62}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const uuid = z.string().uuid().transform(value => value.toLowerCase());
const time = z.string().datetime({ offset: false });
const common = {
  version: z.literal(1),
  product,
  issuer: z.string().url(),
  issuedAt: time,
  expiresAt: time,
};
const evidence = z.discriminatedUnion("kind", [
  z.object({
    ...common, kind: z.literal("account-mapping"),
    batchId: uuid,
    userIds: z.array(uuid).min(1).max(1000)
      .refine(ids => new Set(ids).size === ids.length),
  }).strict(),
  z.object({
    ...common, kind: z.literal("mapping-inventory"),
    accountCount: z.number().int().nonnegative().max(1_000_000),
    batches: z.array(z.object({ batchId: uuid, evidenceSha256: digest }).strict()).max(1000)
      .refine(batches => new Set(batches.map(batch => batch.batchId)).size === batches.length),
  }).strict(),
  z.object({
    ...common, kind: z.literal("erasure-receipt"),
    dependencyId: uuid,
    evidenceSha256: digest,
  }).strict(),
]);

export const productEvidenceTrust = z.object({
  product,
  publicKeyPem: z.string().max(2048),
}).strict();

export function verifyProductLifecycleEvidence(
  bytes: Buffer,
  signature: Buffer,
  expected: z.infer<typeof productEvidenceTrust> & { issuer: string; now?: number },
) {
  if (!bytes.length || bytes.length > 96_000 || signature.length !== 64) {
    throw Error("Invalid evidence or signature size.");
  }
  const key = createPublicKey(expected.publicKeyPem);
  if (key.asymmetricKeyType !== "ed25519" || !verify(null, bytes, key, signature)) {
    throw Error("The evidence signature is not from the configured product authority.");
  }
  const packet = evidence.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  if (packet.product !== expected.product || packet.issuer !== expected.issuer) {
    throw Error("The evidence belongs to a different product or issuer.");
  }
  const issued = Date.parse(packet.issuedAt);
  const expiry = Date.parse(packet.expiresAt);
  const now = expected.now ?? Date.now();
  if (!Number.isSafeInteger(now) || !Number.isFinite(issued) || !Number.isFinite(expiry) ||
      issued > now || expiry <= now || expiry - issued > 24 * 60 * 60 * 1000) {
    throw Error("The evidence is expired or outside the permitted time window.");
  }
  return { packet, sha256: createHash("sha256").update(bytes).digest("hex") };
}


/** Bind the signed cleanup receipt to the bytes the operator reviewed. */
export async function verifyProductErasureArtifact(path: string, expectedSha256: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const metadata = await file.stat();
    if (!metadata.isFile() || metadata.size === 0) {
      throw Error("A nonempty erasure artifact is required.");
    }
    const hash = createHash("sha256");
    for await (const chunk of file.createReadStream({ autoClose: false })) hash.update(chunk);
    if (hash.digest("hex") !== expectedSha256) {
      throw Error("The erasure artifact does not match the signed receipt.");
    }
  } finally {
    await file.close();
  }
}

export async function readProductEvidenceFile(path: string, limit: number) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size < 1 || info.size > limit) throw Error("Invalid evidence file.");
    const buffer = Buffer.alloc(limit + 1);
    let offset = 0;
    while (offset <= limit) {
      const { bytesRead } = await file.read(buffer, offset, buffer.length - offset);
      if (!bytesRead) return buffer.subarray(0, offset);
      offset += bytesRead;
    }
    throw Error("Evidence file exceeds the size limit.");
  } finally {
    await file.close();
  }
}
