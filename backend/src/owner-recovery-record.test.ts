import { generateKeyPairSync, sign } from "node:crypto";
import { expect, it, vi } from "vitest";
import { recordVerifiedOwnerRecoveryProof, startVerifiedOwnerReplacement } from "./owner-recovery-record.js";

const owner = generateKeyPairSync("ed25519");
const approver = generateKeyPairSync("ed25519");
const keyHex = (key: typeof owner.publicKey) =>
  key.export({ format: "der", type: "spki" }).subarray(-32).toString("hex");
const stored = {
  issuer: "https://identity.example/auth/v1",
  owner_user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  challenge_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  enrollment_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  issued_at_ms: "1796260000000",
  expires_at_ms: "1796260300000",
  evidence_sha256: "f".repeat(64),
};
const enrollment = {
  claimant_key: keyHex(owner.publicKey), approver_key: keyHex(approver.publicKey),
  now_ms: "1796260001000",
};
function signFor(role: string, key: typeof owner.privateKey) {
  return sign(null, Buffer.from(JSON.stringify([
    "trillionai.identity.owner-totp-recovery.v1", role, stored.issuer, stored.owner_user_id,
    stored.challenge_id, +stored.issued_at_ms, +stored.expires_at_ms, stored.evidence_sha256,
  ])), key);
}
const proof = {
  ownerSignature: signFor("owner", owner.privateKey),
  approverSignature: signFor("approver", approver.privateKey),
};

function fakeTransaction(
  challengeRows: unknown[] = [stored],
  enrollmentRows: unknown[] = [enrollment],
  resultRows: unknown[] = [{ recorded: true }],
) {
  const query = vi.fn()
    .mockResolvedValueOnce({ rows: challengeRows })
    .mockResolvedValueOnce({ rows: enrollmentRows })
    .mockResolvedValueOnce({ rows: resultRows });
  const db = { inTransaction: <T>(work: (tx: { query: typeof query }) => Promise<T>) => work({ query }) };
  return { db, query };
}

it("binds verification to the locked database records and records only the receipt digest", async () => {
  const { db, query } = fakeTransaction();
  const result = await recordVerifiedOwnerRecoveryProof(db, stored.challenge_id, proof);
  expect(result).toEqual({ transcriptSha256: expect.stringMatching(/^[a-f0-9]{64}$/) });
  expect(query.mock.calls[0]?.[0]).toMatch(/for update/i);
  expect(query.mock.calls[0]?.[1]).toEqual([stored.challenge_id]);
  expect(query.mock.calls[1]?.[0]).toMatch(/for share/i);
  expect(query.mock.calls[1]?.[1]).toEqual([stored.enrollment_id, stored.owner_user_id]);
  expect(query.mock.calls[2]?.[0]).toMatch(/identity_record_owner_recovery_proof/);
  expect(query.mock.calls[2]?.[1]).toEqual([
    stored.challenge_id, stored.owner_user_id, stored.enrollment_id, result?.transcriptSha256,
  ]);
});

it("does not record proofs when the challenge or current enrollment is absent", async () => {
  const noChallenge = fakeTransaction([]);
  expect(await recordVerifiedOwnerRecoveryProof(noChallenge.db, stored.challenge_id, proof)).toBeNull();
  expect(noChallenge.query).toHaveBeenCalledTimes(1);
  const noEnrollment = fakeTransaction([stored], []);
  expect(await recordVerifiedOwnerRecoveryProof(noEnrollment.db, stored.challenge_id, proof)).toBeNull();
  expect(noEnrollment.query).toHaveBeenCalledTimes(2);
});

it("fails closed when proofs do not match the database or the database clock", async () => {
  for (const rows of [
    [{ ...enrollment, approver_key: enrollment.claimant_key }],
    [{ ...enrollment, now_ms: stored.expires_at_ms }],
  ]) {
    const { db, query } = fakeTransaction([stored], rows);
    await expect(recordVerifiedOwnerRecoveryProof(db, stored.challenge_id, proof)).rejects.toThrow();
    expect(query).toHaveBeenCalledTimes(2);
  }
});

it("does not report a consumed challenge as newly recorded", async () => {
  const { db } = fakeTransaction([stored], [enrollment], [{ recorded: false }]);
  expect(await recordVerifiedOwnerRecoveryProof(db, stored.challenge_id, proof)).toBeNull();
});

it("starts a factor replacement only after two signatures are recorded in the same transaction", async () => {
  const { db, query } = fakeTransaction();
  query.mockResolvedValueOnce({ rows: [{ started: true }] });
  await expect(startVerifiedOwnerReplacement(db, stored.challenge_id, proof, stored.issuer))
    .resolves.toEqual({ transcriptSha256: expect.stringMatching(/^[a-f0-9]{64}$/) });
  expect(query.mock.calls[2]?.[0]).toContain("identity_record_owner_recovery_proof");
  expect(query.mock.calls[3]?.[0]).toContain("identity_start_owner_replacement");
  expect(query.mock.calls[3]?.[1]).toEqual([stored.challenge_id]);

  const wrongIssuer = fakeTransaction();
  await expect(startVerifiedOwnerReplacement(wrongIssuer.db, stored.challenge_id, proof, "https://different.example/auth/v1"))
    .rejects.toThrow("different issuer");
  expect(wrongIssuer.query).toHaveBeenCalledTimes(1);

  const denied = fakeTransaction();
  denied.query.mockResolvedValueOnce({ rows: [{ started: false }] });
  await expect(startVerifiedOwnerReplacement(denied.db, stored.challenge_id, proof, stored.issuer))
    .rejects.toThrow("could not be authorized");
});
