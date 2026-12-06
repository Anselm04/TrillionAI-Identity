import { createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";

export const migrationSignupTrust=z.strictObject({
  source:z.string().regex(/^[a-z0-9][a-z0-9_-]{1,63}$/),
  issuer:z.url(),
  publicKeyPem:z.string().max(2048),
});

const packet=z.strictObject({
  version:z.literal(1),kind:z.literal("migration-signup-admissions"),
  source:migrationSignupTrust.shape.source,issuer:migrationSignupTrust.shape.issuer,
  batchId:z.uuid(),issuedAt:z.iso.datetime(),expiresAt:z.iso.datetime(),
  emails:z.array(z.email().max(254).regex(/^[!-~]+$/).transform(value=>value.toLowerCase())).min(1).max(1000),
});
const sha256=(input:string|Buffer)=>createHash("sha256").update(input).digest("hex");

export function verifyMigrationSignupEvidence(
  raw:Buffer,signature:Buffer,trust:z.infer<typeof migrationSignupTrust>,now=Date.now(),
) {
  const expected=migrationSignupTrust.parse(trust);
  const issuer=new URL(expected.issuer);
  const key=createPublicKey(expected.publicKeyPem);
  if (issuer.protocol!=="https:" || issuer.href!==issuer.origin+"/auth/v1" ||
      !raw.length || raw.length>300_000 || signature.length!==64 ||
      key.asymmetricKeyType!=="ed25519" || !verify(null,raw,key,signature)) {
    throw Error("Unverified migration signup evidence.");
  }
  const parsed=packet.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)));
  const starts=Date.parse(parsed.issuedAt), until=Date.parse(parsed.expiresAt);
  if (!Number.isSafeInteger(now) || !Number.isFinite(starts) || !Number.isFinite(until) ||
      parsed.source!==expected.source || parsed.issuer!==expected.issuer || starts>now || until<=now ||
      until-starts>24*60*60*1000 || new Set(parsed.emails).size!==parsed.emails.length) {
    throw Error("Migration evidence is stale or has the wrong scope.");
  }
  return {batchId:parsed.batchId,source:parsed.source,expiresAt:parsed.expiresAt,
    issuer:parsed.issuer,evidenceDigest:sha256(raw),emailDigests:parsed.emails.map(sha256)};
}
