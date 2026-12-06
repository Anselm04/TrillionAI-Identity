import { describe, expect, it } from "vitest";
import { tenantInvitationPage, tenantMemberPage } from "./tenant-page-projection.js";

const stamp = "2026-01-01T00:00:00Z";
const id = (n:number) => "30000000-0000-4000-8000-"+String(n).padStart(12,"0");
const member = (n:number) => ({user_id:id(n),role:"staff",status:"active",created_at:stamp});
const invitation = {id:id(1),recipient_email:"member@identity.invalid",role:"staff",
  created_at:stamp,expires_at:stamp,accepted_at:null,revoked_at:null};

describe("private tenant page projection",()=>{
  it("accepts only the supported empty, denied, and strictly advancing page results",()=>{
    expect(tenantMemberPage({members:[],next_cursor:null},null)).toEqual({kind:"page",data:{members:[],next_cursor:null}});
    expect(tenantInvitationPage({denied:true},null)).toEqual({kind:"denied"});
    const full = Array.from({length:100},(_,i)=>member(i+1));
    expect(tenantMemberPage({members:full,next_cursor:id(100)},null)?.kind).toBe("page");
    expect(tenantMemberPage({members:full,next_cursor:id(5)},null)).toBeNull();
    expect(tenantMemberPage({members:full,next_cursor:id(100)},id(1))).toBeNull();
    expect(tenantMemberPage({members:[member(2),member(2)],next_cursor:null},null)).toBeNull();
  });

  it("never passes newly added raw provider fields through the invitation API",()=>{
    expect(tenantInvitationPage({invitations:[invitation],next_cursor:null},null)?.kind).toBe("page");
    expect(tenantInvitationPage({invitations:[{...invitation,token_digest:"fixture-private"}],next_cursor:null},null)).toBeNull();
    expect(tenantInvitationPage({denied:true,extra:"unexpected"},null)).toBeNull();
    expect(tenantInvitationPage({invitations:[invitation],next_cursor:id(1)},null)).toBeNull();
  });
});
