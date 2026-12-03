import { join } from "node:path";
import { verifyAuditArchive } from "../src/audit-archive.js";
import { auditCheckpointLimits } from "../src/audit-checkpoint.js";
import { readProductEvidenceFile } from "../src/product-lifecycle-evidence.js";

const [startPath, targetPath, archiveDirectory] = process.argv.slice(2);
if (!startPath || !targetPath || !archiveDirectory || process.argv.length !== 5) {
  console.error("Usage: verify-audit-archive <retained-start.json> <retained-terminal.json> <archive-directory>");
  process.exitCode = 1;
} else {
  try {
    const [start, target] = await Promise.all([
      readProductEvidenceFile(startPath, 8192),
      readProductEvidenceFile(targetPath, 4096),
    ]);
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const report = await verifyAuditArchive(JSON.parse(decoder.decode(start)), JSON.parse(decoder.decode(target)), async n => {
      const slot = join(archiveDirectory, String(n).padStart(3, "0"));
      const [checkpoint, signature, events] = await Promise.all([
        readProductEvidenceFile(join(slot, "checkpoint.json"), auditCheckpointLimits.checkpoint),
        readProductEvidenceFile(join(slot, "signature.bin"), 64),
        readProductEvidenceFile(join(slot, "events.json"), auditCheckpointLimits.export),
      ]);
      return { checkpoint, signature, events };
    });
    console.log(JSON.stringify(report));
  } catch {
    console.error("Audit archive verification failed.");
    process.exitCode = 1;
  }
}
