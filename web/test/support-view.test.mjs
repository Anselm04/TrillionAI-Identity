import {supportReceiptStatus} from "../src/support-view.ts";
import assert from 'node:assert/strict';
import test from 'node:test';
import {supportGrant,supportReference,supportSnapshot} from '../src/support-view.ts';

const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const now=Date.parse('2026-12-05T12:00:00Z');
test('support controls accept only a current opaque reference and two fixed fields',()=>{
  const grant={grant_id:id,expires_at:'2026-12-05T12:10:00Z'};
  assert.equal(supportReference('  '+id.toUpperCase()+'  '),id);
  assert.equal(supportReference('https://private.invalid'),null);
  assert.deepEqual(supportGrant(grant,now),{id,expiresAt:Date.parse(grant.expires_at)});
  assert.equal(supportGrant({...grant,token:'unexpected'},now),null);
  assert.equal(supportGrant(grant,Date.parse(grant.expires_at)),null);
  assert.equal(supportGrant({...grant,expires_at:'2027-01-01T00:00:00Z'},now),null);
  assert.deepEqual(supportSnapshot({email_verified:true,authenticator_configured:false}),{authenticatorConfigured:false});
  assert.equal(supportSnapshot({email_verified:true,authenticator_configured:true,email:'unexpected@example.invalid'}),null);
});

test("read-only support acknowledgment is specific to the requested action",()=>{
  assert.equal(supportReceiptStatus("grant",201),true);
  assert.equal(supportReceiptStatus("revoke",204),true);
  assert.equal(supportReceiptStatus("read",200),true);
  assert.equal(supportReceiptStatus("revoke",200),false);
  assert.equal(supportReceiptStatus("grant",200),false);
  assert.equal(supportReceiptStatus("read",201),false);
  assert.equal(supportReceiptStatus("revoke",undefined),false);
});
