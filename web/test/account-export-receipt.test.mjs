import assert from "node:assert/strict";
import test from "node:test";
import {receivedOwnAccountExport} from "../src/account-export-receipt.ts";

const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const data={
  account:{id}, profile:{}, communication_preferences:{optional_email_updates:false},
  policy_receipts:[], memberships:[], app:{},
  export_scope:{account_records:"identity",additional_records:"not_configured",product_coverage:"not_verified"},
};

test("do not hand off incomplete, wrong-account or overstated exports",()=>{
  for(const value of [
    {}, null, [], {...data,account:{id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}},
    {...data,profile:null}, {...data,memberships:{}}, {...data,policy_receipts:false}, {...data,app:null},
    {...data,communication_preferences:{optional_email_updates:"false"}},
    {...data,export_scope:{...data.export_scope,product_coverage:"verified"}},
  ]) assert.equal(receivedOwnAccountExport(value,id),false);
  assert.equal(receivedOwnAccountExport(data,id),true);
  assert.equal(receivedOwnAccountExport({
    ...data, app:{synthetic:{}}, export_scope:{...data.export_scope,additional_records:"from_configured_adapter"},
  },id),true);
});
