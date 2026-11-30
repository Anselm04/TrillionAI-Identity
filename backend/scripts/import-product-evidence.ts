import { readFile, stat } from "node:fs/promises";
import { config } from "../src/config.js";
import { admin } from "../src/supabase.js";
import { productEvidenceTrust, verifyProductLifecycleEvidence } from "../src/product-lifecycle-evidence.js";

async function boundedFile(path: string, maximum: number) {
  const details = await stat(path);
  if (!details.isFile() || details.size > maximum) throw Error("Invalid evidence file.");
  return readFile(path);
}

async function main() {
  const [trustPath, payloadPath, signaturePath] = process.argv.slice(2);
  if (process.argv.length !== 5 || !trustPath || !payloadPath || !signaturePath) {
    throw Error("Usage: npm run import-product-evidence -- <trusted-product.json> <payload.json> <signature.bin>");
  }
  const [trust, payload, signature] = await Promise.all([
    boundedFile(trustPath, 4096), boundedFile(payloadPath, 96_000), boundedFile(signaturePath, 64),
  ]);
  const trusted = productEvidenceTrust.parse(JSON.parse(trust.toString("utf8")));
  const issuer = new URL("/auth/v1", config.SUPABASE_URL).href;
  const { packet, sha256 } = verifyProductLifecycleEvidence(payload, signature, { ...trusted, issuer });
  const result = packet.kind === "account-mapping"
    ? await admin.rpc("identity_import_product_account_mapping", {
        p_product: packet.product, p_batch: packet.batchId, p_evidence_sha256: sha256,
        p_users: packet.userIds,
      }).abortSignal(AbortSignal.timeout(10_000))
    : await admin.rpc("identity_record_product_erasure", {
        p_dependency: packet.dependencyId, p_product: packet.product,
        p_evidence_sha256: packet.evidenceSha256,
      }).abortSignal(AbortSignal.timeout(10_000));
  if (result.error || result.data !== true) throw Error("The evidence could not be committed to the Identity registry.");
  console.info(JSON.stringify({ recorded: true, kind: packet.kind, product: packet.product }));
}

main().catch(() => {
  // Do not echo account UUIDs, payloads, keys or provider error details.
  console.error("Product evidence was not confirmed. Check the trusted key, evidence scope, expiry, and registry state.");
  process.exitCode = 1;
});
