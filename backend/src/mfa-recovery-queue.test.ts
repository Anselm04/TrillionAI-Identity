import { describe, it, expect } from "vitest";
import { recoveryQueueQuery, recoveryQueuePage, readRecoveryQueueRows } from "./mfa-recovery-queue.js";
const id=n=>`${String(n).padStart(8,"0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
const row=n=>({case_id:id(n),user_id:id(100),case_version:n,requested_role:"customer" as const,created_at:"2026-11-23T00:00:00Z"});
describe("owner MFA recovery queue validation",()=>{
 it("defaults to a small, bounded read page",()=>{
   expect(recoveryQueueQuery.parse({})).toEqual({limit:25});
   expect(recoveryQueueQuery.parse({limit:"50"}).limit).toBe(50);
 });
 it("rejects arbitrary filters, sensitive fields and unbounded scans",()=>{
   for(const input of [{limit:51},{limit:-1},{limit:"not-a-number"},{user_id:id(1)},{status:"closed"},{after:"bad"},{limit:10.5}])
     expect(recoveryQueueQuery.safeParse(input).success).toBe(false);
 });
 it("uses a stable cursor only when more records exist",()=>{
   const page=recoveryQueuePage([row(1),row(2),row(3)],2);
   expect(page.cases).toEqual([row(1),row(2)]);
   expect(page.nextCursor).toBe(id(2));
   expect(recoveryQueuePage([row(3)],2).nextCursor).toBeNull();
 });
 it("rejects malformed page size or excessive provider response",()=>{
   expect(()=>recoveryQueuePage([row(1)],0)).toThrow("invalid_recovery_queue_limit");
   expect(()=>recoveryQueuePage([row(1),row(2),row(3)],1)).toThrow("invalid_recovery_queue_page");
 });
});

it("the recovery queue returns only ordered private metadata",()=>{
  const a={case_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001",user_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",case_version:1,requested_role:"customer",created_at:"2026-12-05T00:00:00Z"};
  const b={...a,case_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002"};
  expect(readRecoveryQueueRows([a,b],undefined,1)).toEqual({cases:[a],nextCursor:a.case_id});
  expect(readRecoveryQueueRows([a],a.case_id,25)).toBeNull();
  expect(readRecoveryQueueRows([b,a],undefined,25)).toBeNull();
  expect(readRecoveryQueueRows([a,b],undefined,1)?.cases).toHaveLength(1);
  expect(readRecoveryQueueRows([a,b,a],undefined,1)).toBeNull();
  expect(readRecoveryQueueRows([{...a,opaque:"not part of the projection"}],undefined,25)).toBeNull();
});
