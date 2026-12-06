import assert from "node:assert/strict";
import test from "node:test";
import {readSessionInventory} from "../src/session-inventory-receipt.ts";

const active="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const current={id:active,current_session:true,created_at:null,updated_at:"2026-12-01T02:03:04.567+00:00"};
const peer={id:other,current_session:false,created_at:null,updated_at:null};

test("accept only a single matching current session and known metadata projection",()=>{
  assert.deepEqual(readSessionInventory({sessions:[current,peer]},active,200),[current,peer]);
  const extended={...peer,last_refreshed_at:null,session_kind:"connected_application"};
  assert.deepEqual(readSessionInventory({sessions:[current,extended]},active,200),[current,extended]);
  for(const sessions of [
    [], [peer], [current,current], [current,{...peer,current_session:true}], [{...current,id:other}],
    [current,{...peer,created_at:"untrusted"}], [current,{...peer,session_kind:"connected_application"}],
    [current,{...peer,provider_metadata:"unnecessary"}],
  ]) assert.equal(readSessionInventory({sessions},active,200),null);
  assert.equal(readSessionInventory(null,active,200),null);
});

test("require a final 200 and the exact inventory envelope",()=>{
  for(const status of [undefined, 201, 202, 204, 206]) {
    assert.equal(readSessionInventory({sessions:[current,peer]},active,status),null);
  }
  assert.equal(readSessionInventory({sessions:[current,peer],error:"pending"},active,200),null);
  assert.deepEqual(readSessionInventory({sessions:[current,peer]},active,200),[current,peer]);
});
