import { execFile } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { verifyProductLifecycleEvidence } from "./product-lifecycle-evidence.js";
import { verifyProductMappingInventory } from "./product-mapping-inventory.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const scope = {
  product: "fixture-product", issuer: "https://identity.example/auth/v1",
};
const trust = { ...scope, now: Date.parse("2026-11-30T09:00:00Z"),
  publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString() };
const context = { ...scope, version: 1,
  issuedAt: "2026-11-30T08:30:00Z", expiresAt: "2026-11-30T10:00:00Z" };

function packet(data: object) {
  const bytes = Buffer.from(JSON.stringify({ ...context, ...data }));
  return verifyProductLifecycleEvidence(bytes, sign(null, bytes, privateKey), trust);
}

const first = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const second = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const firstBatch = packet({ kind: "account-mapping", batchId: first, userIds: [first] });
const secondBatch = packet({ kind: "account-mapping", batchId: second, userIds: [second] });
const entries = [
  { batchId: first, evidenceSha256: firstBatch.sha256 },
  { batchId: second, evidenceSha256: secondBatch.sha256 },
];

function inventory(accountCount: number, batches = entries) {
  const result = packet({ kind: "mapping-inventory", accountCount, batches }).packet;
  if (result.kind !== "mapping-inventory") throw Error("Expected a mapping inventory");
  return result;
}

test("counts the exact signed batches and accepts an explicitly empty inventory", async () => {
  const load = async (id: string) => id === first ? firstBatch : secondBatch;
  await expect(verifyProductMappingInventory(inventory(2), load))
    .resolves.toEqual({ accountCount: 2, batchCount: 2 });
  await expect(verifyProductMappingInventory(inventory(0, []), load))
    .resolves.toEqual({ accountCount: 0, batchCount: 0 });
});

test("rejects missing or substituted batches and an incorrect total", async () => {
  await expect(verifyProductMappingInventory(inventory(2), async id => {
    if (id === first) return firstBatch;
    throw Error("missing");
  })).rejects.toThrow("missing");
  const incorrect = inventory(2, [
    entries[0]!, { batchId: second, evidenceSha256: createHash("sha256").update("substitution").digest("hex") },
  ]);
  const load = async (id: string) => id === first ? firstBatch : secondBatch;
  await expect(verifyProductMappingInventory(incorrect, load)).rejects.toThrow("does not match");
  await expect(verifyProductMappingInventory(inventory(3), load)).rejects.toThrow("account count");
  expect(() => inventory(2, [entries[0]!, entries[0]!])).toThrow();
});

test("rejects the same account in multiple verified batches", async () => {
  const duplicate = packet({ kind: "account-mapping", batchId: second, userIds: [first.toUpperCase()] });
  const manifest = inventory(2, [entries[0]!, { batchId: second, evidenceSha256: duplicate.sha256 }]);
  await expect(verifyProductMappingInventory(manifest, async id => id === first ? firstBatch : duplicate))
    .rejects.toThrow("more than one batch");
});


test("verifies the product inventory through the offline command", async () => {
  const directory = await mkdtemp(join(tmpdir(), "identity-mapping-inventory-"));
  try {
    const dates = {
      issuedAt: new Date(Date.now() - 60_000).toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    async function writeSigned(name: string, content: object) {
      const bytes = Buffer.from(JSON.stringify({ ...context, ...dates, ...content }));
      await Promise.all([
        writeFile(join(directory, name + ".json"), bytes),
        writeFile(join(directory, name + ".sig"), sign(null, bytes, privateKey)),
      ]);
      return createHash("sha256").update(bytes).digest("hex");
    }

    const trustPath = join(directory, "trust.json");
    await writeFile(trustPath, JSON.stringify({ product: scope.product, publicKeyPem: trust.publicKeyPem }));
    const evidenceSha256 = await writeSigned(first, { kind: "account-mapping", batchId: first, userIds: [first] });
    await writeSigned("inventory", {
      kind: "mapping-inventory", accountCount: 1, batches: [{ batchId: first, evidenceSha256 }],
    });
    const run = promisify(execFile);
    const args = [
      "--import", "tsx", "scripts/verify-product-mapping.ts", scope.issuer, trustPath,
      join(directory, "inventory.json"), join(directory, "inventory.sig"), directory,
    ];
    const options = { env: { ...process.env, SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" } };
    const { stdout } = await run(process.execPath, args, options);
    expect(JSON.parse(stdout)).toEqual({
      verified: true, recorded: false, product: scope.product, accountCount: 1, batchCount: 1,
    });
    await rm(join(directory, first + ".sig"));
    await expect(run(process.execPath, args, options)).rejects.toMatchObject({ code: 1 });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
