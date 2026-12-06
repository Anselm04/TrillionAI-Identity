import { createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";

// An independent operator supplies the trust anchor, not the feed.
const sourceSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{2,47}$/);
const packetSchema = z.strictObject({
  version: z.literal(1), kind: z.literal("credential-breach"),
  source: sourceSchema, issuer: z.url(), userId: z.uuid(),
  observedAt: z.iso.datetime(), expiresAt: z.iso.datetime(),
  evidenceSha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export interface BreachTrust {
  source: string;
  issuer: string;
  publicKeyPem: string;
  maxAgeSeconds: number;
}
export function verifyBreachPacket(raw: Buffer, signature: Buffer, trust: BreachTrust, now = Date.now()) {
  const issuer = new URL(trust.issuer);
  if (issuer.protocol !== "https:" || issuer.username || issuer.password ||
      issuer.search || issuer.hash || !sourceSchema.safeParse(trust.source).success ||
      !Number.isSafeInteger(trust.maxAgeSeconds) || trust.maxAgeSeconds < 60 ||
      trust.maxAgeSeconds > 31536000 || !Number.isSafeInteger(now) ||
      raw.length === 0 || raw.length > 8192 || signature.length !== 64 ||
      trust.publicKeyPem.length > 2048) throw Error("Invalid breach trust or envelope");
  const key = createPublicKey(trust.publicKeyPem);
  if (key.asymmetricKeyType !== "ed25519" || !verify(null, raw, key, signature))
    throw Error("Invalid breach signature");
  const p = packetSchema.parse(JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(raw)));
  const observed = Date.parse(p.observedAt), expiry = Date.parse(p.expiresAt);
  if (p.source !== trust.source || p.issuer !== trust.issuer ||
      !Number.isFinite(observed) || !Number.isFinite(expiry) ||
      observed > now || now - observed > trust.maxAgeSeconds * 1000 ||
      expiry <= now || expiry <= observed || expiry - observed > trust.maxAgeSeconds * 1000)
    throw Error("Expired or incorrectly scoped breach evidence");
  return Object.freeze({userId:p.userId, source:p.source, observedAt:p.observedAt,
    evidenceSha256:p.evidenceSha256, packetSha256:createHash("sha256").update(raw).digest("hex")});
}

// For independently authorized operators only. The existing database RPC
// checks enabled source, account existence, replay and atomic audit.
export async function ingestBreachPacket(raw: Buffer, signature: Buffer, trust: BreachTrust,
  record: (userId:string, source:string, digest:string, observedAt:string) => Promise<unknown>,
  now = Date.now()) {
  const p = verifyBreachPacket(raw, signature, trust, now);
  if (await record(p.userId,p.source,p.evidenceSha256,p.observedAt) !== true)
    throw Error("Breach recording not confirmed");
  return p.packetSha256;
}
