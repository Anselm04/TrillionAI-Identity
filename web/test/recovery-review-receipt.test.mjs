import assert from "node:assert/strict";
import test from "node:test";
import {confirmedRecoveryAction,readRecoveryAssessment,readRecoveryPage,readRecoveryPreview} from "../src/recovery-review-receipt.ts";

const key="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const row={case_id:key,user_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",case_version:1,requested_role:"customer",created_at:"2026-12-05T00:00:00Z"};
test("only a verified recovery queue page can show a case",()=>{
  assert.equal(readRecoveryPage(200,{cases:[row],nextCursor:null},null)?.cases.length,1);
  assert.equal(readRecoveryPage(200,{cases:[row],nextCursor:null},key),null);
  assert.equal(readRecoveryPage(200,{cases:[row],nextCursor:key},null),null);
  assert.equal(readRecoveryPage(200,{cases:[{...row,case_version:0}],nextCursor:null},null),null);
});
test("review receipts never imply an unlock and reset requires an exact confirmation",()=>{
  const attestation={recorded:true,authorizationGranted:false,mfaChanged:false};
  assert.equal(confirmedRecoveryAction("review",201,attestation),true);
  assert.equal(confirmedRecoveryAction("review",200,attestation),false);
  assert.equal(confirmedRecoveryAction("review",201,{recorded:true}),false);
  assert.equal(confirmedRecoveryAction("approve",201,{decision:"approved",mfaChanged:false,unlockAuthorized:false}),true);
  assert.equal(confirmedRecoveryAction("reject",200,{closed:true,decision:"rejected",authorizationGranted:false,mfaChanged:false}),true);
  assert.equal(confirmedRecoveryAction("reset",200,{resetRecorded:true,sessionsRevokedAtReset:true}),true);
  assert.equal(confirmedRecoveryAction("reset",200,{resetRecorded:true,sessionsRevokedAtReset:false}),false);
});
test("assessment and factor previews accept only known read-only fields",()=>{
  const outcome={status:"independent_review_recorded",independentReviewCount:2,unlockAuthorized:false,mfaResetAuthorized:false};
  assert.deepEqual(readRecoveryAssessment(200,outcome),{status:outcome.status,independentReviewCount:2});
  assert.equal(readRecoveryAssessment(200,{...outcome,independentReviewCount:-1}),null);
  assert.equal(readRecoveryAssessment(200,{...outcome,status:"unknown"}),null);
  assert.deepEqual(readRecoveryPreview(200,{totpCount:1,otherFactorCount:0,mfaChanged:false,unlockAuthorized:false}),{totpCount:1,otherFactorCount:0});
  assert.equal(readRecoveryPreview(200,{totpCount:"1",otherFactorCount:0,mfaChanged:false,unlockAuthorized:false}),null);
});
