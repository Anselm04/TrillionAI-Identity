import assert from "node:assert/strict";
import test from "node:test";
import {readDeletionReadiness} from "../src/deletion-readiness-receipt.ts";

const clean={ownershipConflicts:[],productCleanupPending:false,billingConnected:true,storeAcknowledgementRequired:false,canRequestDeletion:true};
test("the browser does not show a contradictory deletion readiness reply",()=>{
  assert.deepEqual(readDeletionReadiness(200,clean),clean);
  assert.equal(readDeletionReadiness(200,{...clean,productCleanupPending:true}),null);
  assert.equal(readDeletionReadiness(200,{...clean,billingConnected:false,storeAcknowledgementRequired:null}),null);
  assert.equal(readDeletionReadiness(200,{...clean,storeAcknowledgementRequired:null}),null);
  assert.equal(readDeletionReadiness(201,clean),null);
});
test("known blockers stay separate and an app-store acknowledgment is still advisory",()=>{
  const team={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",name:"Fixture organisation"};
  const blocked={...clean,ownershipConflicts:[team],canRequestDeletion:false};
  assert.deepEqual(readDeletionReadiness(200,blocked),blocked);
  assert.equal(readDeletionReadiness(200,{...blocked,ownershipConflicts:[team,team]}),null);
  assert.equal(readDeletionReadiness(200,{...blocked,ownershipConflicts:[{...team,id:"unknown"}]}),null);
  assert.equal(readDeletionReadiness(200,{...clean,storeAcknowledgementRequired:true})?.storeAcknowledgementRequired,true);
});
