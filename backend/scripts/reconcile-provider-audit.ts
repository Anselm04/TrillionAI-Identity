import { readProductEvidenceFile } from "../src/product-lifecycle-evidence.js";
import { reconcileProviderAudit } from "../src/provider-audit-evidence.js";

const paths = process.argv.slice(2);
if (paths.length !== 3) {
  console.error("Usage: reconcile-provider-audit <trust.json> <observations.json> <provider-projection.json>");
  process.exitCode = 1;
} else {
  try {
    const limits = [4096, 16_384, 262_144];
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    const [trust, observations, projected] = await Promise.all(paths.map(async (path, i) =>
      JSON.parse(decoder.decode(await readProductEvidenceFile(path, limits[i]!)))));
    const result = reconcileProviderAudit(trust, observations, projected);
    console.log(JSON.stringify(result));
    if (!result.matched) process.exitCode = 1;
  } catch {
    console.error("Provider audit reconciliation input is invalid.");
    process.exitCode = 1;
  }
}
