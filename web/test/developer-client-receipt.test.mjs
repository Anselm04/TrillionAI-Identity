import assert from "node:assert/strict";
import test from "node:test";
import {readDeveloperClients,readManageableOrganisations,registeredDeveloperClient} from "../src/developer-client-receipt.ts";

const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const input={name:"Example test app",client_type:"public",redirect_uris:["https://identity.example.invalid/auth/callback"]};
test("registration requires status, exact requested fields and typed registry ID",()=>{
  const receipt={id,...input};
  assert.equal(registeredDeveloperClient(201,receipt,input),true);
  for(const value of [{},{...receipt,client_type:"confidential"},{...receipt,redirect_uris:["https://other.example.invalid/auth/callback"]},{...receipt,redirect_uris:["https://identity.example.invalid/auth/callback?code=unexpected"]}]){
    assert.equal(registeredDeveloperClient(201,value,input),false);
  }
  assert.equal(registeredDeveloperClient(200,receipt,input),false);
});
test("registry page rejects malformed, duplicate or stale-cursor rows",()=>{
  const c={id,...input,created_at:"2026-12-01T00:00:00Z",revoked_at:null};
  assert.equal(readDeveloperClients({clients:[c],next_cursor:null},null)?.clients.length,1);
  assert.equal(readDeveloperClients({clients:[c],next_cursor:id},null),null);
  assert.equal(readDeveloperClients({clients:[c,c],next_cursor:null},null),null);
  assert.equal(readDeveloperClients({clients:[c],next_cursor:null},id),null);
  assert.equal(readDeveloperClients({clients:[{...c,redirect_uris:[]}],next_cursor:null},null),null);
  assert.deepEqual(readManageableOrganisations({organisations:[{id,name:"Synthetic",role:"customer"}]}),[]);
  assert.equal(readManageableOrganisations({organisations:[{id,name:"Synthetic",role:"owner"}]})?.length,1);
});
