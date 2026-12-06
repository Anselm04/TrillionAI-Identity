import assert from "node:assert/strict";
import test from "node:test";
import {readAccountAccess} from "../src/account-access-receipt.ts";

const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const receipt={id,email:"synthetic@example.invalid",role:"customer",mfa_enabled:false};
test("protected UI requires a precise receipt for its signed-in account",()=>{
  assert.deepEqual(readAccountAccess(receipt,id),{kind:"profile",profile:receipt});
  assert.equal(readAccountAccess({...receipt,email:""},id)?.kind,"profile");
  for(const wrong of [{},{...receipt,id:other},{...receipt,role:"unknown"},{...receipt,mfa_enabled:null},
    {...receipt,mfa_required:true},{...receipt,metadata:"not-part-of-receipt"},null,[]]){
    assert.equal(readAccountAccess(wrong,id),null);
  }
});
test("an MFA challenge is not a profile or proof of account access",()=>{
  assert.deepEqual(readAccountAccess({mfa_required:true,mfa_factor_id:other},id),{kind:"mfa",factorId:other});
  assert.equal(readAccountAccess({mfa_required:false,mfa_factor_id:other},id),null);
  assert.equal(readAccountAccess({mfa_required:true,mfa_factor_id:"bad"},id),null);
});
