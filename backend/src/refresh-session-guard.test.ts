import { describe,it,expect } from "vitest";
import {refreshedSessionBinding as binding,refreshedSessionDecision as decision, refreshCredentialSchema}
  from "./refresh-session-guard.js";

const user="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const session="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
function jwt(claims: Record<string,unknown>){
  return "header."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".signature";
}
const good=jwt({sub:user,session_id:session,aud:"authenticated"});
const valid={accessToken:good,refreshUserId:user,verifiedUserId:user,verifiedContactConfirmed:true};
describe("refreshed bearer session binding",()=>{
  it("binds the independently verified user and actual JWT session",()=>{
    expect(binding(valid)).toEqual({userId:user,sessionId:session});
  });
  it("rejects provider refresh/user mismatch and unverified email",()=>{
    expect(binding({...valid,refreshUserId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc"})).toBeNull();
    expect(binding({...valid,verifiedUserId:undefined})).toBeNull();
    expect(binding({...valid,verifiedContactConfirmed:false})).toBeNull();
  });
  it("rejects arbitrary session claims, client-bound JWTs and invalid tokens",()=>{
    expect(binding({...valid,accessToken:jwt({sub:user})})).toBeNull();
    expect(binding({...valid,accessToken:jwt({sub:user,session_id:"forged"})})).toBeNull();
    expect(binding({...valid,accessToken:jwt({sub:user,session_id:session,client_id:"external-app"})})).toBeNull();
    expect(binding({...valid,accessToken:"not-a-jwt"})).toBeNull();
  });
  it("does not return a guest credential for a permanent account",()=>{
    const claims={sub:user,session_id:session,aud:"authenticated"};
    expect(binding({...valid,accessToken:jwt({...claims,is_anonymous:true})})).toBeNull();
    expect(binding({...valid,accessToken:jwt({...claims,is_anonymous:"false"})})).toBeNull();
    expect(binding({...valid,verifiedUserAnonymous:true})).toBeNull();
    expect(binding({...valid,accessToken:jwt({...claims,is_anonymous:false}),verifiedUserAnonymous:false}))
      .toEqual({userId:user,sessionId:session});
  });
  it("refuses revoked and unavailable DB inventory, including undefined responses",()=>{
    expect(decision(true,false)).toBe("active");
    expect(decision(false,false)).toBe("revoked");
    for(const value of [undefined,null,{},1,"true"])expect(decision(value,false)).toBe("unavailable");
    expect(decision(true,true)).toBe("unavailable");
  });
});

describe("refresh credential input compatibility",()=>{
  it("allows only the documented compact shape before the long-token boundary",()=>{
    expect(refreshCredentialSchema.safeParse("sample00test").success).toBe(true);
    for (const short of ["short","Sample00test","sample-0test","sample00tes","sample00test0"]) {
      expect(refreshCredentialSchema.safeParse(short).success).toBe(false);
    }
  });
  it("preserves existing long-token input and rejects non-string data",()=>{
    expect(refreshCredentialSchema.safeParse("a".repeat(48)).success).toBe(true);
    expect(refreshCredentialSchema.safeParse(123456789012).success).toBe(false);
  });
});
