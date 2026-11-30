import { execFile } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { verifyProductErasureArtifact, verifyProductLifecycleEvidence } from "./product-lifecycle-evidence.js";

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


test("verifies retained cleanup bytes against a signed erasure receipt", async () => {
  const directory = await mkdtemp(join(tmpdir(), "identity-erasure-artifact-"));
  try {
    const artifact = join(directory, "cleanup.json");
    const artifactBytes = Buffer.from('{"cleanup":"completed"}');
    const evidenceSha256 = createHash("sha256").update(artifactBytes).digest("hex");
    const proof = signed({ ...context, kind: "erasure-receipt", dependencyId: subject, evidenceSha256 });
    const { packet } = verifyProductLifecycleEvidence(proof.bytes, proof.signature, trusted);
    if (packet.kind !== "erasure-receipt") throw Error("Expected a signed erasure receipt");
    await expect(verifyProductErasureArtifact(artifact, packet.evidenceSha256)).rejects.toThrow();
    await writeFile(artifact, artifactBytes);
    await expect(verifyProductErasureArtifact(artifact, packet.evidenceSha256)).resolves.toBeUndefined();
    await writeFile(artifact, Buffer.concat([artifactBytes, Buffer.from("\n")]));
    await expect(verifyProductErasureArtifact(artifact, packet.evidenceSha256)).rejects.toThrow("does not match");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("verifies archived product evidence without an Identity service credential", async () => {
  const directory = await mkdtemp(join(tmpdir(), "identity-erasure-cli-"));
  try {
    const artifact = join(directory, "cleanup.json");
    const trustPath = join(directory, "trusted-product.json");
    const receiptPath = join(directory, "receipt.json");
    const signaturePath = join(directory, "signature.bin");
    const artifactBytes = Buffer.from('{"cleanup":"completed"}');
    const evidenceSha256 = createHash("sha256").update(artifactBytes).digest("hex");
    const proof = signed({
      ...context, kind: "erasure-receipt", dependencyId: subject, evidenceSha256,
      issuedAt: new Date(Date.now() - 60_000).toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    await Promise.all([
      writeFile(artifact, artifactBytes),
      writeFile(trustPath, JSON.stringify({ product: trusted.product, publicKeyPem: trusted.publicKeyPem })),
      writeFile(receiptPath, proof.bytes),
      writeFile(signaturePath, proof.signature),
    ]);
    const run = promisify(execFile);
    const options = { env: { ...process.env, SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" } };
    const args = [
      "--import", "tsx", "scripts/import-product-evidence.ts", "--verify-only", issuer,
      trustPath, receiptPath, signaturePath,
    ];
    const result = await run(process.execPath, [...args, artifact], options);
    expect(JSON.parse(result.stdout)).toEqual({
      verified: true, recorded: false, kind: "erasure-receipt", product: trusted.product,
    });
    await expect(run(process.execPath, args, options)).rejects.toMatchObject({ code: 1 });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
