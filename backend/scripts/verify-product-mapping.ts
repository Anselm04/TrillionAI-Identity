import { join } from "node:path";
import { productEvidenceTrust, readProductEvidenceFile, verifyProductLifecycleEvidence } from "../src/product-lifecycle-evidence.js";
import { verifyProductMappingInventory } from "../src/product-mapping-inventory.js";

async function main() {
  const [issuer, trustPath, inventoryPath, signaturePath, batchDirectory] = process.argv.slice(2);
  if (process.argv.length !== 7 || ![issuer, trustPath, inventoryPath, signaturePath, batchDirectory].every(Boolean)) {
    throw Error("Invalid arguments.");
  }
  const trust = productEvidenceTrust.parse(JSON.parse((await readProductEvidenceFile(trustPath, 4096)).toString("utf8")));
  const expected = { ...trust, issuer, now: Date.now() };
  async function readEvidence(payload: string, signature: string) {
    const [bytes, proof] = await Promise.all([readProductEvidenceFile(payload, 96_000), readProductEvidenceFile(signature, 64)]);
    return verifyProductLifecycleEvidence(bytes, proof, expected);
  }

  const { packet } = await readEvidence(inventoryPath, signaturePath);
  if (packet.kind !== "mapping-inventory") throw Error("A signed mapping inventory is required.");
  const totals = await verifyProductMappingInventory(packet, batchId =>
    readEvidence(join(batchDirectory, batchId + ".json"), join(batchDirectory, batchId + ".sig")));
  console.info(JSON.stringify({ verified: true, recorded: false, product: packet.product, ...totals }));
}

main().catch(() => {
  console.error("Mapping inventory was not verified. Check signatures, issuer, batch files, digests, and account count.");
  process.exitCode = 1;
});
