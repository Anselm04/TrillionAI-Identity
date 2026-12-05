import { readProductEvidenceFile } from "../src/product-lifecycle-evidence.js";
import { maximumSignupDenylistBytes, validateSignupDenylist } from "../src/signup-denylist-preflight.js";

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 2 || !args[0] || !args[1]) throw Error("Invalid input.");
  const bytes = await readProductEvidenceFile(args[1], maximumSignupDenylistBytes);
  console.log(JSON.stringify({ checked: true, applied: false, ...validateSignupDenylist(bytes, args[0]) }));
}

main().catch(() => {
  console.error("Signup denylist not validated. Check the approved digest and sorted exact ASCII domains.");
  process.exitCode = 1;
});
