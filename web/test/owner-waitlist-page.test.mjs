import assert from "node:assert/strict";
import test from "node:test";
import { ownerWaitlistPagePath, ownerWaitlistPageSize as size, validatedWaitlistPage } from "../src/owner-waitlist-page.ts";

const row = n => ({
  request_id: "aaaaaaaa-aaaa-4aaa-8aaa-" + String(n).padStart(12,"0"),
  email: `waitlist${n}@example.test`,
  requested_at: "2026-12-05T08:30:00+00:00",
  expires_at: "2026-12-06T08:30:00+00:00",
});
const cursor = item => ({after_id:item.request_id,after_time:item.requested_at});

test("accepts only bounded pages with an exact final cursor", () => {
  const requests=Array.from({length:size},(_,i)=>row(i));
  const page={requests,next:cursor(requests.at(-1))};
  assert.deepEqual(validatedWaitlistPage(page),page);
  assert.deepEqual(validatedWaitlistPage({requests:[],next:null}),{requests:[],next:null});
  assert.equal(validatedWaitlistPage({...page,next:cursor(requests[0])}),null);
  assert.equal(validatedWaitlistPage({...page,next:null}),null);
  assert.equal(validatedWaitlistPage({...page,requests:[...requests,row(size)]}),null);
  const path = new URL(ownerWaitlistPagePath(page.next),"https://identity.invalid");
  assert.equal(path.pathname,"/owner/signup-waitlist");
  assert.equal(path.searchParams.get("after_time"),page.next.after_time);
  assert.equal(path.searchParams.get("after_id"),page.next.after_id);
  assert.equal(path.searchParams.get("limit"),String(size));
});

test("rejects extra private fields, duplicate IDs and invalid contact data", () => {
  const item=row(1);
  assert.equal(validatedWaitlistPage({requests:[item,item],next:null}),null);
  for (const invalid of [{...item,note:"private"}, {...item,email:"invalid"},
    {...item,expires_at:item.requested_at},{...item,requested_at:"now"}]) {
    assert.equal(validatedWaitlistPage({requests:[invalid],next:null}),null);
  }
});
