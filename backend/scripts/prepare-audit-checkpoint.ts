import { auditCheckpointLimits, auditCheckpointTrust, prepareAuditCheckpoint } from "../src/audit-checkpoint.js";
import { readProductEvidenceFile } from "../src/product-lifecycle-evidence.js";

const [trustPath, eventsPath] = process.argv.slice(2);
if (!trustPath || !eventsPath || process.argv.length !== 4) {
  console.error("Usage: prepare-audit-checkpoint <retained-start.json> <events.json>");
  process.exitCode = 1;
} else {
  try {
    const [trust, events] = await Promise.all([
      readProductEvidenceFile(trustPath, 8192),
      readProductEvidenceFile(eventsPath, auditCheckpointLimits.export),
    ]);
    const expected = auditCheckpointTrust.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(trust)));
    process.stdout.write(prepareAuditCheckpoint(events, expected));
  } catch {
    console.error("Audit checkpoint preparation failed.");
    process.exitCode = 1;
  }
}
