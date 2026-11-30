import { generateKeyPairSync, sign } from "node:crypto";
import { expect, test } from "vitest";
import { verifyProductLifecycleEvidence } from "./product-lifecycle-evidence.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const issuer = "https://identity.example/auth/v1";
const now = Date.parse("2026-11-30T09:00:00Z");
const trusted = { product: "appforge", issuer, now,
  publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString() };
const subject = "abababab-abab-4aba-8aba-abababababab";
const context = {
  version: 1, product: trusted.product, issuer,
  issuedAt: "2026-11-30T08:30:00Z", expiresAt: "2026-11-30T10:00:00Z",
};
const mapping = { ...context, kind: "account-mapping", batchId: subject, userIds: [subject] };
function signed(packet: object) {
  const bytes = Buffer.from(JSON.stringify(packet));
  return { bytes, signature: sign(null, bytes, privateKey) };
}

test("accepts only byte-exact signed product and issuer evidence", () => {
  const { bytes, signature } = signed(mapping);
  const result = verifyProductLifecycleEvidence(bytes, signature, trusted);
  expect(result.packet).toEqual(mapping);
  expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(() => verifyProductLifecycleEvidence(Buffer.concat([bytes, Buffer.from(" ")]), signature, trusted))
    .toThrow("signature");
  expect(() => verifyProductLifecycleEvidence(bytes, signature, { ...trusted, product: "testlab" }))
    .toThrow("different product");
  expect(() => verifyProductLifecycleEvidence(bytes, signature, { ...trusted, issuer: issuer + "-other" }))
    .toThrow("different product");
});

test("fails closed on expired and ambiguous mapping records", () => {
  const proof = signed(mapping);
  expect(() => verifyProductLifecycleEvidence(proof.bytes, proof.signature, { ...trusted, now: now + 7200000 }))
    .toThrow("expired");
  const duplicate = signed({ ...mapping, userIds: [subject, subject.toUpperCase()] });
  expect(() => verifyProductLifecycleEvidence(duplicate.bytes, duplicate.signature, trusted)).toThrow();
  const email = signed({ ...mapping, userIds: ["name@example.test"] });
  expect(() => verifyProductLifecycleEvidence(email.bytes, email.signature, trusted)).toThrow();
});

test("accepts a cleanup result bound to one dependency and permits no raw product records", () => {
  const receipt = { ...context, kind: "erasure-receipt", dependencyId: subject, evidenceSha256: "a".repeat(64) };
  const proof = signed(receipt);
  expect(verifyProductLifecycleEvidence(proof.bytes, proof.signature, trusted).packet).toEqual(receipt);
  const injected = signed({ ...receipt, data: "product record" });
  expect(() => verifyProductLifecycleEvidence(injected.bytes, injected.signature, trusted)).toThrow();
});
