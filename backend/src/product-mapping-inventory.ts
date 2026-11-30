import type { verifyProductLifecycleEvidence } from "./product-lifecycle-evidence.js";

type VerifiedEvidence = ReturnType<typeof verifyProductLifecycleEvidence>;
type Inventory = Extract<VerifiedEvidence["packet"], { kind: "mapping-inventory" }>;

export async function verifyProductMappingInventory(
  inventory: Inventory,
  readBatch: (batchId: string) => Promise<VerifiedEvidence>,
) {
  const users = new Set<string>();
  for (const expected of inventory.batches) {
    const { packet, sha256 } = await readBatch(expected.batchId);
    if (packet.kind !== "account-mapping" || packet.batchId !== expected.batchId ||
        packet.product !== inventory.product || packet.issuer !== inventory.issuer ||
        sha256 !== expected.evidenceSha256) {
      throw Error("Mapping batch does not match the signed inventory.");
    }
    for (const user of packet.userIds) {
      if (users.has(user)) throw Error("Account appears in more than one batch.");
      users.add(user);
    }
  }
  if (users.size !== inventory.accountCount) throw Error("Mapping account count does not match the signed inventory.");
  return { accountCount: users.size, batchCount: inventory.batches.length };
}
