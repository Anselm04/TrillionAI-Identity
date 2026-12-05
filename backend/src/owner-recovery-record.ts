import { createPublicKey } from "node:crypto";
import { z } from "zod";
import { verifyOwnerRecoveryProof } from "./owner-recovery-proof.js";

const uuid = z.string().uuid();
const hex = z.string().regex(/^[a-f0-9]{64}$/);
const unsignedMillis = z.string().regex(/^(0|[1-9][0-9]{0,14})$/).transform(Number);
const storedChallenge = z.object({
  challenge_id: uuid,
  enrollment_id: uuid,
  owner_user_id: uuid,
  issuer: z.string().max(2048),
  issued_at_ms: unsignedMillis,
  expires_at_ms: unsignedMillis,
  evidence_sha256: hex,
}).strict();
const storedEnrollment = z.object({
  claimant_key: hex,
  approver_key: hex,
  now_ms: unsignedMillis,
}).strict();

interface CeremonyTransaction {
  query(sql: string, parameters: string[]): Promise<{ rows: unknown[] }>;
}

export interface OwnerRecoveryOperatorDatabase {
  /** All queries must use one PostgreSQL connection and transaction, committing
   * before this method resolves and rolling back if work throws. */
  inTransaction<T>(work: (tx: CeremonyTransaction) => Promise<T>): Promise<T>;
}

function publicKey(rawHex: string) {
  // RFC 8410 SubjectPublicKeyInfo for Ed25519: absent parameters, 32 raw bytes.
  const prefix = Buffer.from("302a300506032b6570032100", "hex");
  return createPublicKey({
    key: Buffer.concat([prefix, Buffer.from(rawHex, "hex")]),
    format: "der",
    type: "spki",
  });
}

/** Internal operator boundary. Accept only a trusted database adapter; never
 * expose this as a route or use a browser/mobile or ordinary service role.
 * Recording authentic proof is not permission to change authentication. */
export async function recordVerifiedOwnerRecoveryProof(
  db: OwnerRecoveryOperatorDatabase,
  challengeId: string,
  proof: Parameters<typeof verifyOwnerRecoveryProof>[1],
  expectedIssuer?: string,
): Promise<{ transcriptSha256: string } | null> {
  const requestedId = uuid.parse(challengeId).toLowerCase();
  return db.inTransaction(async tx => {
    const challengeResult = await tx.query(
      `select id as challenge_id, enrollment_id, owner_user_id, issuer,
         issued_at_ms::text, expires_at_ms::text, evidence_sha256
       from public.identity_owner_recovery_challenges
       where id=$1::uuid for update`,
      [requestedId],
    );
    const [challenge] = storedChallenge.array().max(1).parse(challengeResult.rows);
    if (!challenge) return null;
    if (challenge.challenge_id !== requestedId) throw Error("Unexpected recovery challenge.");
    if (expectedIssuer !== undefined && challenge.issuer !== expectedIssuer) {
      throw Error("Recovery challenge belongs to a different issuer.");
    }

    const enrollmentResult = await tx.query(
      `select e.claimant_key, e.approver_key,
         floor(extract(epoch from clock_timestamp())*1000)::bigint::text as now_ms
       from public.identity_owner_recovery_enrollments e
       join public.identity_global_roles g on g.user_id=e.owner_user_id
       where e.id=$1::uuid and e.owner_user_id=$2::uuid
         and e.revoked_at is null and g.role='owner'
       for share of e,g`,
      [challenge.enrollment_id, challenge.owner_user_id],
    );
    const [enrollment] = storedEnrollment.array().max(1).parse(enrollmentResult.rows);
    if (!enrollment) return null;

    const receipt = verifyOwnerRecoveryProof({
      issuer: challenge.issuer,
      ownerId: challenge.owner_user_id,
      challengeId: challenge.challenge_id,
      issuedAt: challenge.issued_at_ms,
      expiresAt: challenge.expires_at_ms,
      evidenceSha256: challenge.evidence_sha256,
    }, proof, {
      ownerKey: publicKey(enrollment.claimant_key),
      approverKey: publicKey(enrollment.approver_key),
    }, enrollment.now_ms);

    const recorded = await tx.query(
      "select public.identity_record_owner_recovery_proof($1::uuid,$2::uuid,$3::uuid,$4::text) as recorded",
      [challenge.challenge_id, challenge.owner_user_id, challenge.enrollment_id, receipt.transcriptSha256],
    );
    const result = z.tuple([z.object({ recorded: z.boolean() }).strict()]).parse(recorded.rows);
    return result[0].recorded ? receipt : null;
  });
}


/** Start a separately issued factor replacement on an exact first-party Auth
 * session. A failed transition rolls back both the proof and its audit. */
export async function startVerifiedOwnerReplacement(
  db: OwnerRecoveryOperatorDatabase,
  challengeId: string,
  proof: Parameters<typeof verifyOwnerRecoveryProof>[1],
  expectedIssuer: string,
): Promise<{ transcriptSha256: string } | null> {
  if (!expectedIssuer) throw Error("The trusted recovery issuer is required.");
  const id = uuid.parse(challengeId).toLowerCase();
  return db.inTransaction(async tx => {
    const receipt = await recordVerifiedOwnerRecoveryProof({
      inTransaction: work => work(tx),
    }, id, proof, expectedIssuer);
    if (!receipt) return null;

    const started = await tx.query(
      "select public.identity_start_owner_replacement($1::uuid) as started", [id],
    );
    const [{ started: applied }] = z.tuple([z.strictObject({ started: z.boolean() })]).parse(started.rows);
    if (!applied) throw Error("Owner factor replacement could not be authorized.");
    return receipt;
  });
}
