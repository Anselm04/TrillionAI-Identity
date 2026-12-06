import { migrationSignupTrust, verifyMigrationSignupEvidence } from "../src/migration-signup-evidence.js";
import { readProductEvidenceFile } from "../src/product-lifecycle-evidence.js";

async function main() {
  const args=process.argv.slice(2);
  const [mode,trustPath,packetPath,signaturePath]=args;
  if (args.length!==4 || (mode!=="--verify" && mode!=="--apply") || !trustPath || !packetPath || !signaturePath) {
    throw Error("Invalid arguments.");
  }
  const [trust,packet,signature]=await Promise.all([
    readProductEvidenceFile(trustPath,4096),readProductEvidenceFile(packetPath,300_000),
    readProductEvidenceFile(signaturePath,64),
  ]);
  const verified=verifyMigrationSignupEvidence(packet,signature,migrationSignupTrust.parse(JSON.parse(trust.toString("utf8"))));
  if (mode==="--apply") {
    const database=new URL(process.env.IDENTITY_PRODUCT_EVIDENCE_DATABASE_URL??"");
    if (!["postgres:","postgresql:"].includes(database.protocol) || !database.hostname ||
        database.search || database.hash || process.env.IDENTITY_PRODUCT_EVIDENCE_ISSUER!==verified.issuer) {
      throw Error("Unverified migration target.");
    }
    const {Client}=await import("pg");
    const connection=new Client({connectionString:database.href,ssl:{rejectUnauthorized:true},
      connectionTimeoutMillis:5000,statement_timeout:10000});
    await connection.connect();
    try {
      const result=await connection.query(
        "select public.identity_record_migration_signup_admissions($1,$2,$3,$4,$5) as recorded",
        [verified.batchId,verified.source,verified.evidenceDigest,verified.emailDigests,verified.expiresAt],
      );
      if (result.rows[0]?.recorded!==true) throw Error("Admissions not confirmed.");
    } finally {
      await connection.end();
    }
  }
  console.info(JSON.stringify({verified:true,applied:mode==="--apply",accountCount:verified.emailDigests.length}));
}
main().catch(()=>{
  console.error("Migration signup evidence was not confirmed. Check the approved signer, scope and active admission policy.");
  process.exitCode=1;
});
