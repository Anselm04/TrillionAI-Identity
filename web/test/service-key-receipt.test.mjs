import assert from "node:assert/strict";
import test from "node:test";
import {parseOneTimeServiceKey,readServiceCredentialPage,serviceCredentialRevocationConfirmed} from "../src/service-key-receipt.ts";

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

test("credential inventory accepts only metadata and an advancing cursor",()=>{
  const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const at="2026-12-05T00:00:00.000Z";
  const row={id,name:"Fixture",secret_hint:"tai_sk_00000000",scopes:["identity:service:read"],created_at:at,
    expires_at:at,revoked_at:null,last_used_at:null};
  const page={credentials:[row],next_cursor:null};
  assert.equal(readServiceCredentialPage(200,page,null)?.credentials.length,1);
  assert.equal(readServiceCredentialPage(200,page,id),null);
  assert.equal(readServiceCredentialPage(200,{...page,next_cursor:id},null),null);
  assert.equal(readServiceCredentialPage(200,{...page,credentials:[{...row,unexpected:"private"}]},null),null);
  assert.equal(serviceCredentialRevocationConfirmed(204),true);
  assert.equal(serviceCredentialRevocationConfirmed(200),false);
});
