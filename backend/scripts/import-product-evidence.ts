import { productEvidenceTrust, readProductEvidenceFile, verifyProductErasureArtifact, verifyProductLifecycleEvidence } from "../src/product-lifecycle-evidence.js";

async function main() {
  const args = process.argv.slice(2);
  const verifyOnly = args[0] === "--verify-only";
  const offlineIssuer = verifyOnly ? args[1] : undefined;
  const files = verifyOnly ? args.slice(2) : args;
  const [trustPath, payloadPath, signaturePath, artifactPath] = files;
  if (!trustPath || !payloadPath || !signaturePath || files.length > 4 || (verifyOnly && !offlineIssuer)) {
    throw Error("Invalid product evidence arguments.");
  }
  const [trust, payload, signature] = await Promise.all([
    readProductEvidenceFile(trustPath, 4096), readProductEvidenceFile(payloadPath, 96_000), readProductEvidenceFile(signaturePath, 64),
  ]);
  const trusted = productEvidenceTrust.parse(JSON.parse(trust.toString("utf8")));
  const issuer = offlineIssuer ?? process.env.IDENTITY_PRODUCT_EVIDENCE_ISSUER;
  if (!issuer) throw Error("A trusted issuer is required.");
  const origin = new URL(issuer);
  if (origin.protocol !== "https:" || origin.href !== origin.origin + "/auth/v1") {
    throw Error("A canonical HTTPS Auth issuer is required.");
  }
  const { packet, sha256 } = verifyProductLifecycleEvidence(payload, signature, { ...trusted, issuer });
  if (packet.kind === "mapping-inventory") {
    throw Error("Use the mapping inventory verifier.");
  }
  if (packet.kind === "erasure-receipt") {
    if (!artifactPath) throw Error("An erasure artifact is required.");
    await verifyProductErasureArtifact(artifactPath, packet.evidenceSha256);
  } else if (artifactPath) {
    throw Error("Unexpected erasure artifact for an account mapping.");
  }
  if (verifyOnly) {
    console.info(JSON.stringify({ verified: true, recorded: false, kind: packet.kind, product: packet.product }));
    return;
  }

  const database = new URL(process.env.IDENTITY_PRODUCT_EVIDENCE_DATABASE_URL ?? "");
  if (!["postgres:", "postgresql:"].includes(database.protocol) || !database.hostname ||
      database.href.includes("?") || database.href.includes("#")) throw Error("Invalid operator database address.");
  const { Client } = await import("pg");
  const client = new Client({ connectionString: database.href, ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  await client.connect();
  try {
    const result = packet.kind === "account-mapping"
      ? await client.query(
        "select public.identity_import_product_account_mapping($1::text,$2::uuid,$3::text,$4::uuid[]) as recorded",
        [packet.product,packet.batchId,sha256,packet.userIds],
      )
      : await client.query(
        "select public.identity_record_product_erasure($1::uuid,$2::text,$3::text) as recorded",
        [packet.dependencyId,packet.product,packet.evidenceSha256],
      );
    if (result.rows[0]?.recorded !== true) throw Error("Verified product evidence could not be committed.");
  } finally {
    await client.end();
  }
  console.info(JSON.stringify({ recorded: true, kind: packet.kind, product: packet.product }));
}

main().catch(() => {
  // Do not echo account UUIDs, payloads, keys or provider error details.
  console.error("Product evidence was not confirmed. Check the trusted key, evidence scope, expiry, and registry state.");
  process.exitCode = 1;
});
