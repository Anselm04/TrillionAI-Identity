import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyOwnerRecoveryProof } from "./owner-recovery-proof.js";

const owner = generateKeyPairSync("ed25519");
const approver = generateKeyPairSync("ed25519");
const foreign = generateKeyPairSync("ed25519");
const issuedAt = Date.parse("2026-12-03T01:00:00Z");
const challenge = {
  issuer: "https://identity.example/auth/v1",
  ownerId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  challengeId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  issuedAt,
  expiresAt: issuedAt + 300_000,
  evidenceSha256: "a".repeat(64),
};
const trust = { ownerKey: owner.publicKey, approverKey: approver.publicKey };
function signature(role: string, key: typeof owner.privateKey, c = challenge) {
  return sign(null, Buffer.from(JSON.stringify([
    "trillionai.identity.owner-totp-recovery.v1", role, c.issuer, c.ownerId,
    c.challengeId, c.issuedAt, c.expiresAt, c.evidenceSha256,
  ])), key);
}
const proofs = {
  ownerSignature: signature("owner", owner.privateKey),
  approverSignature: signature("approver", approver.privateKey),
};
const now = issuedAt + 1_000;

describe("owner TOTP recovery proof preflight", () => {
  it("verifies distinct enrolled keys and returns a digest, not an authorization", () => {
    expect(verifyOwnerRecoveryProof(challenge, proofs, trust, now)).toEqual({
      transcriptSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
  });
  it("rejects an owner attempting to supply both proofs", () => {
    const self = { ...proofs, approverSignature: signature("approver", owner.privateKey) };
    expect(() => verifyOwnerRecoveryProof(challenge, self, trust, now)).toThrow();
    const reconstructed = generateKeyPairSync("ed25519").publicKey;
    expect(() => verifyOwnerRecoveryProof(challenge, self, {
      ownerKey: owner.publicKey, approverKey: owner.publicKey,
    }, now)).toThrow(/distinct/);
    expect(() => verifyOwnerRecoveryProof(challenge, proofs, {
      ...trust, approverKey: reconstructed,
    }, now)).toThrow();
  });
  it("rejects missing, swapped, untrusted, or wrong-domain approval", () => {
    for (const approverSignature of [
      Buffer.alloc(0), proofs.ownerSignature, signature("approver", foreign.privateKey),
      signature("owner", approver.privateKey),
    ]) expect(() => verifyOwnerRecoveryProof(challenge, { ...proofs, approverSignature }, trust, now)).toThrow();
  });
  it.each([
    { issuer: "https://another.example/auth/v1" },
    { ownerId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" },
    { challengeId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" },
    { evidenceSha256: "b".repeat(64) },
    { expiresAt: challenge.expiresAt + 1 },
  ])("binds both signatures to the exact challenge (%j)", delta => {
    expect(() => verifyOwnerRecoveryProof({ ...challenge, ...delta }, proofs, trust, now)).toThrow();
  });
  it("rejects signed challenges outside the permitted time window", () => {
    expect(() => verifyOwnerRecoveryProof(challenge, proofs, trust, issuedAt - 1)).toThrow();
    expect(() => verifyOwnerRecoveryProof(challenge, proofs, trust, challenge.expiresAt)).toThrow();
    for (const expiresAt of [issuedAt, issuedAt + 900_001]) {
      const c = { ...challenge, expiresAt };
      expect(() => verifyOwnerRecoveryProof(c, {
        ownerSignature: signature("owner", owner.privateKey, c),
        approverSignature: signature("approver", approver.privateKey, c),
      }, trust, now)).toThrow();
    }
  });
  it("requires canonical provider URLs and rejects unknown challenge fields", () => {
    for (const c of [
      { ...challenge, issuer: "http://identity.example/auth/v1" },
      { ...challenge, issuer: "https://identity.example/auth/v1?extra=1" },
      { ...challenge, issuer: "https://name@identity.example/auth/v1" },
      { ...challenge, accountRole: "owner" },
    ]) expect(() => verifyOwnerRecoveryProof(c, {
      ownerSignature: signature("owner", owner.privateKey, c),
      approverSignature: signature("approver", approver.privateKey, c),
    }, trust, now)).toThrow();
  });
});
