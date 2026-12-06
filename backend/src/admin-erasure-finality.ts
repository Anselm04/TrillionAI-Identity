import { createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";
import type { ErasureApproval } from "./admin-erasure-approval.js";

const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const id = z.string().regex(/^[a-z][a-z0-9_-]{0,62}$/);
const scope = z.strictObject({ system: id, kind: z.enum(["product", "billing"]) });
const authority = scope.extend({ issuer: z.url(), publicKeyPem: z.string().min(1).max(2048) });
const authorities = z.array(authority).min(1).max(32);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const date = z.iso.datetime();
const plan = z.strictObject({
  version: z.literal(1), operationId: z.uuid(), subjectId: z.uuid(),
  systems: z.array(scope).min(1).max(32),
});
const receipt = z.strictObject({
  version: z.literal(1), purpose: z.literal("admin-erasure-finality"),
  ...scope.shape, issuer: z.url(), operationId: z.uuid(), subjectId: z.uuid(),
  cleanupPlanSha256: digest, cleanupComplete: z.literal(true),
  issuedAt: date, expiresAt: date, frozenUntil: date,
});
const bundle = z.strictObject({
  plan: z.string().min(1).max(8192),
  receipts: z.array(z.strictObject({
    body: z.string().min(1).max(2048), signature: z.string().regex(/^[a-f0-9]{128}$/),
  })).min(1).max(32),
});
const keyFor = (piece: z.infer<typeof scope>) => `${piece.kind}:${piece.system}`;
const parse = (bytes: Buffer) => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;

export function verifyAdministrativeFinality(
  approval: ErasureApproval, trustBytes: Buffer, trustSha256: string, bundleBytes: Buffer, now = Date.now(),
): { verifiedReceipts: number; validUntil: string } {
  const approvalStart = Date.parse(approval.issuedAt), approvalExpiry = Date.parse(approval.expiresAt);
  if (!Number.isSafeInteger(now) || !(approvalStart <= now && now < approvalExpiry)
      || !digest.safeParse(trustSha256).success || trustBytes.length > 96_000 || hash(trustBytes) !== trustSha256
      || bundleBytes.length > 160_000) throw Error("Invalid finality envelope");
  const trusted = authorities.parse(parse(trustBytes));
  const evidence = bundle.parse(parse(bundleBytes));
  if (hash(Buffer.from(evidence.plan, "utf8")) !== approval.cleanupPlanSha256) throw Error("Cleanup plan differs");
  const selected = plan.parse(JSON.parse(evidence.plan));
  if (selected.operationId !== approval.operationId || selected.subjectId !== approval.subjectId) {
    throw Error("Cleanup plan belongs to a different operation");
  }
  const expected = new Map(trusted.map(entry => [keyFor(entry), entry]));
  const required = new Set(selected.systems.map(keyFor));
  if (expected.size !== trusted.length || required.size !== selected.systems.length
      || !selected.systems.some(system => system.kind === "billing")
      || required.size !== expected.size || [...required].some(key => !expected.has(key))) {
    throw Error("Cleanup plan omits or duplicates a required system");
  }
  const keys = new Set<string>();
  const verified = new Set<string>();
  let validUntil = approvalExpiry;
  for (const e of evidence.receipts) {
    const raw = Buffer.from(e.body, "utf8");
    if (raw.length > 2048) throw Error("Receipt is too large");
    const r = receipt.parse(parse(raw));
    const key = keyFor(r), trust = expected.get(key);
    if (!trust || verified.has(key) || trust.issuer !== r.issuer || new URL(r.issuer).protocol !== "https:"
        || r.operationId !== approval.operationId || r.subjectId !== approval.subjectId
        || r.cleanupPlanSha256 !== approval.cleanupPlanSha256) throw Error("Receipt differs from approved scope");
    const signer = createPublicKey(trust.publicKeyPem);
    if (signer.asymmetricKeyType !== "ed25519" || !verify(null, raw, signer, Buffer.from(e.signature, "hex"))) {
      throw Error("Receipt signature is invalid");
    }
    const fingerprint = hash(signer.export({ type: "spki", format: "der" }));
    if (keys.has(fingerprint)) throw Error("Independent systems must have distinct signing keys");
    const issued = Date.parse(r.issuedAt), expiry = Date.parse(r.expiresAt), frozen = Date.parse(r.frozenUntil);
    if (!(approvalStart <= issued && issued <= now && now < expiry && expiry - issued <= 900_000
      && frozen >= approvalExpiry)) throw Error("Receipt is stale or does not cover the operation");
    validUntil = Math.min(validUntil, expiry);
    keys.add(fingerprint);
    verified.add(key);
  }
  if (verified.size !== required.size) throw Error("Not every required system supplied finality evidence");
  return { verifiedReceipts: verified.size, validUntil: new Date(validUntil).toISOString() };
}
