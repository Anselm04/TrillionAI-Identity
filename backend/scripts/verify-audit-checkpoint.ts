import { auditCheckpointLimits, auditCheckpointTrust, verifyAuditCheckpoint } from "../src/audit-checkpoint.js";
import { readProductEvidenceFile } from "../src/product-lifecycle-evidence.js";

const [trustPath, checkpointPath, signaturePath, exportPath] = process.argv.slice(2);
if (!trustPath || !checkpointPath || !signaturePath || !exportPath || process.argv.length !== 6) {
  console.error("Usage: verify-audit-checkpoint <trusted-anchor.json> <checkpoint.json> <signature.bin> <events.json>");
  process.exitCode = 1;
} else {
  try {
    const [trust, checkpoint, signature, events] = await Promise.all([
      readProductEvidenceFile(trustPath, 8192),
      readProductEvidenceFile(checkpointPath, auditCheckpointLimits.checkpoint),
      readProductEvidenceFile(signaturePath, 64),
      readProductEvidenceFile(exportPath, auditCheckpointLimits.export),
    ]);
    const expected = auditCheckpointTrust.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(trust)));
    console.log(JSON.stringify(verifyAuditCheckpoint(checkpoint, signature, events, expected)));
  } catch {
    console.error("Audit checkpoint verification failed.");
    process.exitCode = 1;
  }
}
