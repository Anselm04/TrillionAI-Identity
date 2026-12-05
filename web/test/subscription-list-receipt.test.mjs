import assert from "node:assert/strict";
import test from "node:test";
import {readAccountSubscriptions} from "../src/subscription-list-receipt.ts";

const record={id:"sub_fixture",plan:"test",amountLabel:"Example",status:"active",renewsAt:null,accessUntil:null,store:"direct"};
test("subscription controls require a verified complete session-scoped reply",()=>{
  assert.deepEqual(readAccountSubscriptions(200,{subscriptions:[record]}),[record]);
  assert.deepEqual(readAccountSubscriptions(200,{subscriptions:[]}),[]);
  assert.equal(readAccountSubscriptions(201,{subscriptions:[record]}),null);
  assert.equal(readAccountSubscriptions(200,{subscriptions:[record,record]}),null);
  assert.equal(readAccountSubscriptions(200,{subscriptions:[{...record,status:"unknown"}]}),null);
});
test("unverified store links are not rendered as subscription-management actions",()=>{
  const store={...record,store:"apple"};
  assert.deepEqual(readAccountSubscriptions(200,{subscriptions:[{...store,manageUrl:"http://example.invalid/"}]}),[store]);
  assert.equal(readAccountSubscriptions(200,{subscriptions:[{...store,manageUrl:"https://store.example.invalid/settings"}]})?.[0].manageUrl,"https://store.example.invalid/settings");
});
