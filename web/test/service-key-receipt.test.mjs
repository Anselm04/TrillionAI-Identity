import assert from "node:assert/strict";
import test from "node:test";
import {parseOneTimeServiceKey} from "../src/service-key-receipt.ts";

const name = "Synthetic rotation";
const secret = "tai_sk_" + "a".repeat(64);
const valid = {
  id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",name,secret,
  scopes:["identity:service:read"],expires_at:"2026-12-15T00:00:00.000Z",
  one_time_display:true,
};

test("a one-time secret is accepted only for the complete matching issuance receipt",()=>{
  assert.ok(parseOneTimeServiceKey(valid,name)===secret);
  for(const reply of [
    null,{}, {secret}, {...valid,name:"Different label"},
    {...valid,one_time_display:false}, {...valid,scopes:[]},
    {...valid,scopes:["other:scope"]}, {...valid,secret:"fixture-unknown"},
    {...valid,expires_at:"2026-12-15"}, {...valid,id:"unknown"},
  ]) assert.ok(parseOneTimeServiceKey(reply,name)===null);
});
