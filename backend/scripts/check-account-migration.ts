import { accountMigrationPreflight } from "../src/account-migration-preflight.js";
import { readProductEvidenceFile } from "../src/product-lifecycle-evidence.js";

async function main() {
  const [expectedSource,expectedTarget,sourcePath,targetPath,mappingPath]=process.argv.slice(2);
  if (process.argv.length!==7 || !expectedSource || !expectedTarget || !sourcePath || !targetPath || !mappingPath) {
    throw Error("Invalid arguments.");
  }
  const [sourceBytes,targetBytes,mappingBytes]=await Promise.all([
    readProductEvidenceFile(sourcePath,700_000),
    readProductEvidenceFile(targetPath,700_000),
    readProductEvidenceFile(mappingPath,1_100_000),
  ]);
  const result=accountMigrationPreflight({expectedSource,expectedTarget,sourceBytes,targetBytes,mappingBytes});
  console.info(JSON.stringify({checked:true,applied:false,...result}));
}
main().catch(()=>{
  console.error("Account migration was not validated. Check the approved scopes, inventory digests, and complete one-to-one mapping.");
  process.exitCode=1;
});
