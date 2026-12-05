import { createHash } from "node:crypto";
import { z } from "zod";

const scope = z.string().regex(/^[a-z0-9][a-z0-9_-]{1,63}$/);
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const identityId = z.string().uuid().transform(value => value.toLowerCase());
const sourceInventory = z.strictObject({
  source:scope,
  account_refs:z.array(digest).min(1).max(5000),
});
const targetInventory = z.strictObject({
  target:scope,
  eligible_identity_ids:z.array(identityId).min(1).max(10000),
});
const mapping = z.strictObject({
  source:scope,target:scope,
  source_inventory_sha256:digest,target_inventory_sha256:digest,
  accounts:z.array(z.strictObject({source_ref:digest,identity_id:identityId})).min(1).max(5000),
});
const decode = (bytes:Uint8Array) => JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;
const sha256 = (bytes:Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export function accountMigrationPreflight(input:{
  expectedSource:string; expectedTarget:string;
  sourceBytes:Uint8Array; targetBytes:Uint8Array; mappingBytes:Uint8Array;
}) {
  const expectedSource=scope.parse(input.expectedSource);
  const expectedTarget=scope.parse(input.expectedTarget);
  const source=sourceInventory.parse(decode(input.sourceBytes));
  const target=targetInventory.parse(decode(input.targetBytes));
  const proposal=mapping.parse(decode(input.mappingBytes));
  if (source.source!==expectedSource || proposal.source!==expectedSource ||
      target.target!==expectedTarget || proposal.target!==expectedTarget ||
      proposal.source_inventory_sha256!==sha256(input.sourceBytes) ||
      proposal.target_inventory_sha256!==sha256(input.targetBytes)) {
    throw Error("Migration scope or inventory digest differs.");
  }

  const pending=new Set(source.account_refs);
  const eligible=new Set(target.eligible_identity_ids);
  if (pending.size!==source.account_refs.length || eligible.size!==target.eligible_identity_ids.length) {
    throw Error("Inventory contains duplicate accounts.");
  }
  const used=new Set<string>();
  for (const row of proposal.accounts) {
    if (!pending.delete(row.source_ref) || !eligible.has(row.identity_id) || used.has(row.identity_id)) {
      throw Error("The proposal has an unknown or duplicate account mapping.");
    }
    used.add(row.identity_id);
  }
  if (pending.size) throw Error("The proposal does not account for the entire source.");
  // This offline check does not grant authority, verify a hosted provider,
  // create accounts, or handle emails, plaintext passwords or verifiers.
  return { accountCount:used.size, mappingSha256:sha256(input.mappingBytes) };
}
