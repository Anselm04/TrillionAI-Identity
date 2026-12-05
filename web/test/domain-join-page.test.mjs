import assert from 'node:assert/strict';
import test from 'node:test';
import { domainJoinPagePath, validatedDomainJoinPage } from '../src/domain-join-page.ts';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const row = { request_id:id, email:'verified@example.test', requested_at:'2026-12-05T08:30:00+00:00' };

test('domain review expects only a bounded scoped page and valid opaque cursor', () => {
  assert.deepEqual(validatedDomainJoinPage({requests:[row],next:null}),{requests:[row],next:null});
  assert.equal(validatedDomainJoinPage({requests:[row],next:id}),null);
  assert.equal(validatedDomainJoinPage({requests:[{...row,private_note:'not viewable'}],next:null}),null);
  assert.equal(validatedDomainJoinPage({requests:[row,row],next:null}),null);
  assert.equal(validatedDomainJoinPage({requests:[{...row,requested_at:'invalid'}],next:null}),null);
  const rows = Array.from({length:20},(_,i)=>({...row,request_id:id.slice(0,-4)+String(i).padStart(4,'0')}));
  assert.deepEqual(validatedDomainJoinPage({requests:rows,next:rows.at(-1).request_id}),{requests:rows,next:rows.at(-1).request_id});
  assert.equal(validatedDomainJoinPage({requests:rows,next:null}),null);
  assert.throws(()=>domainJoinPagePath('../other',null));
  assert.equal(domainJoinPagePath(id,id),'/v1/organisations/'+id+'/domain-join-requests?limit=20&after='+id);
});
