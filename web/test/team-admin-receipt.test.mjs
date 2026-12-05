import assert from "node:assert/strict";
import test from "node:test";
import {confirmedTeamCreation,confirmedTeamMutation,readTeamMembers,readTeamOrganisations} from "../src/team-admin-receipt.ts";

const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const name="Fixture organisation";
const row={user_id:id,role:"staff",status:"active",created_at:"2026-12-05T00:00:00Z"};
test("team changes require the existing typed confirmation",()=>{
  const receipt={organisation:{id,name},role:"owner"};
  assert.equal(confirmedTeamCreation(201,receipt,name),true);
  assert.equal(confirmedTeamCreation(201,receipt,"Different organisation"),false);
  assert.equal(confirmedTeamCreation(200,receipt,name),false);
  assert.equal(confirmedTeamCreation(201,{...receipt,role:"staff"},name),false);
  assert.equal(confirmedTeamMutation(204),true);
  assert.equal(confirmedTeamMutation(200),false);
});
test("malformed or nonadvancing team pages cannot expose management controls",()=>{
  const organisations=[{id,name,role:"owner"}];
  assert.deepEqual(readTeamOrganisations({organisations}),organisations);
  assert.equal(readTeamOrganisations({organisations:[...organisations,...organisations]}),null);
  assert.equal(readTeamOrganisations({organisations:[{id,name,role:"unrecognized"}]}),null);
  assert.equal(readTeamMembers({members:[row],next_cursor:null},null)?.members.length,1);
  assert.equal(readTeamMembers({members:[row],next_cursor:null},id),null);
  assert.equal(readTeamMembers({members:[row],next_cursor:id},null),null);
});
