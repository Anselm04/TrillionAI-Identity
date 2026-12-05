import {createHash} from "node:crypto";
import {expect,test} from "vitest";
import {accountMigrationPreflight} from "./account-migration-preflight.js";

const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value));
const sha=(value:Uint8Array)=>createHash("sha256").update(value).digest("hex");
const first="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const next="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const refs=["a".repeat(64),"b".repeat(64)];
function fixture() {
  const sourceBytes=bytes({source:"source-fixture",account_refs:refs});
  const targetBytes=bytes({target:"target-fixture",eligible_identity_ids:[first,next]});
  const proposal={
    source:"source-fixture",target:"target-fixture",
    source_inventory_sha256:sha(sourceBytes),target_inventory_sha256:sha(targetBytes),
    accounts:[{source_ref:refs[0],identity_id:first},{source_ref:refs[1],identity_id:next}],
  };
  const check=(input:unknown=proposal)=>accountMigrationPreflight({
    expectedSource:"source-fixture",expectedTarget:"target-fixture",
    sourceBytes,targetBytes,mappingBytes:bytes(input),
  });
  return {check,proposal};
}

test("a complete one-to-one mapping passes with counts and digest only",()=>{
  const {check,proposal}=fixture();
  expect(check()).toEqual({accountCount:2,mappingSha256:sha(bytes(proposal))});
});

test("rejects incomplete, duplicated, unknown and wrong-project mappings",()=>{
  const {check,proposal}=fixture();
  expect(()=>check({...proposal,accounts:proposal.accounts.slice(1)})).toThrow();
  expect(()=>check({...proposal,target:"different-target"})).toThrow();
  expect(()=>check({...proposal,target_inventory_sha256:"c".repeat(64)})).toThrow();
  expect(()=>check({...proposal,accounts:[proposal.accounts[0],{source_ref:refs[1],identity_id:first.toUpperCase()}]})).toThrow();
  expect(()=>check({...proposal,accounts:[proposal.accounts[0],{source_ref:"f".repeat(64),identity_id:next}]})).toThrow();
});

test("does not accept tokens, verifiers or unreviewed account fields",()=>{
  const {check,proposal}=fixture();
  expect(()=>check({...proposal,password:"synthetic-not-allowed"})).toThrow();
  expect(()=>check({...proposal,accounts:[{...proposal.accounts[0],email:"synthetic@example.test"},proposal.accounts[1]]})).toThrow();
});
