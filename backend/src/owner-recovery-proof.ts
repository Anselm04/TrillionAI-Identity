import { createHash, verify, type KeyObject } from "node:crypto";
import { z } from "zod";

const purpose = "trillionai.identity.owner-totp-recovery.v1";
const maximumLifetimeMs = 15 * 60 * 1_000;
const uuid = z.string().uuid().refine(value => value === value.toLowerCase());
const timestamp = z.number().int().nonnegative();

function isProviderIssuer(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.pathname === "/auth/v1" &&
      !url.username && !url.password && !url.search && !url.hash &&
      value === url.origin + url.pathname;
  } catch {
    return false;
  }
}

const challengeSchema = z.object({
  issuer: z.string().max(2048).refine(isProviderIssuer),
  ownerId: uuid,
  challengeId: uuid,
  issuedAt: timestamp,
  expiresAt: timestamp,
  evidenceSha256: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

type Role = "owner" | "approver";
type RecoveryChallenge = z.infer<typeof challengeSchema>;

function transcript(challenge: RecoveryChallenge, role: Role) {
  return Buffer.from(JSON.stringify([
    purpose, role, challenge.issuer, challenge.ownerId, challenge.challengeId,
    challenge.issuedAt, challenge.expiresAt, challenge.evidenceSha256,
  ]), "utf-8");
}

function eligible(key: KeyObject) {
  return key.type === "public" && key.asymmetricKeyType === "ed25519";
}

/**
 * Pure preflight: the caller must supply the stored challenge and current,
 * independently enrolled public keys. No credentials are enrolled here.
 * Success is not permission to reset. A future execution path must recheck the
 * current owner and enrollment and atomically consume the nonce and audit.
 */
export function verifyOwnerRecoveryProof(
  storedChallenge: unknown,
  proofs: { ownerSignature: Buffer; approverSignature: Buffer },
  enrolled: { ownerKey: KeyObject; approverKey: KeyObject },
  now: number,
): { transcriptSha256: string } {
  const challenge = challengeSchema.parse(storedChallenge);
  if (!Number.isSafeInteger(now) || now < challenge.issuedAt ||
      now >= challenge.expiresAt ||
      challenge.expiresAt - challenge.issuedAt > maximumLifetimeMs) {
    throw Error("Owner recovery challenge is outside its validity window.");
  }
  const { ownerKey, approverKey } = enrolled;
  if (!eligible(ownerKey) || !eligible(approverKey) || ownerKey.equals(approverKey)) {
    throw Error("Owner recovery requires distinct enrolled Ed25519 public keys.");
  }
  const { ownerSignature, approverSignature } = proofs;
  const ownerTranscript = transcript(challenge, "owner");
  const approverTranscript = transcript(challenge, "approver");
  if (!Buffer.isBuffer(ownerSignature) || ownerSignature.length !== 64 ||
      !Buffer.isBuffer(approverSignature) || approverSignature.length !== 64 ||
      !verify(null, ownerTranscript, ownerKey, ownerSignature) ||
      !verify(null, approverTranscript, approverKey, approverSignature)) {
    throw Error("Owner recovery signatures did not match the enrolled keys and challenge.");
  }
  // Both signatures have fixed lengths. Hash their digests rather than
  // returning proof material, and commit to the exact challenge transcripts.
  const transcriptSha256 = createHash("sha256").update(JSON.stringify([
    ownerTranscript.toString("utf-8"), approverTranscript.toString("utf-8"),
    createHash("sha256").update(ownerSignature).digest("hex"),
    createHash("sha256").update(approverSignature).digest("hex"),
  ])).digest("hex");
  return { transcriptSha256 };
}
