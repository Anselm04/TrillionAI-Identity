import {generateKeyPairSync,sign} from "node:crypto";
import {expect,it} from "vitest";
import {verifyErasureApproval} from "./admin-erasure-approval.js";
const now=Date.parse("2026-12-06T01:00:00Z");
function fixture(){
 const {publicKey,privateKey}=generateKeyPairSync("ed25519");
 const trust={issuer:"https://identity.example/auth/v1",publicKeyPem:publicKey.export({type:"spki",format:"pem"}).toString()};
 const expected={operationId:"a9100000-0000-4000-8000-000000000001",subjectId:"a9100000-0000-4000-8000-000000000002",requesterId:"a9100000-0000-4000-8000-000000000003",cleanupPlanSha256:"a".repeat(64)};
 const p={version:1,purpose:"administrative-erasure",issuer:trust.issuer,...expected,approvalId:"a9100000-0000-4000-8000-000000000004",issuedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+60000).toISOString()};
 function packet(overrides:Record<string,unknown>={}){
 const raw=Buffer.from(JSON.stringify({...p,...overrides}));return {raw,signature:sign(null,raw,privateKey)};
 }
 return {trust,expected,p,packet};
}
it("accepts only a signed exact-subject approval",()=>{
 const f=fixture(),p=f.packet();
 expect(verifyErasureApproval(p.raw,p.signature,f.trust,f.expected,now)).toEqual(f.p);
});
it("rejects mismatched subject, operation, requester, cleanup plan and purpose",()=>{
 const f=fixture();
 for(const change of [{subjectId:f.p.requesterId},{operationId:f.p.approvalId},{requesterId:f.p.subjectId},{cleanupPlanSha256:"b".repeat(64)},{purpose:"other"}]){
 const p=f.packet(change);expect(()=>verifyErasureApproval(p.raw,p.signature,f.trust,f.expected,now)).toThrow();
 }
});
it("rejects expired, future, excessive lifetime, tampered and wrong-authority approvals",()=>{
 const f=fixture();
 for(const change of [{expiresAt:new Date(now).toISOString()},{issuedAt:new Date(now+1000).toISOString()},{expiresAt:new Date(now+901000).toISOString()}]){
 const p=f.packet(change);expect(()=>verifyErasureApproval(p.raw,p.signature,f.trust,f.expected,now)).toThrow();
 }
 const p=f.packet();expect(()=>verifyErasureApproval(Buffer.concat([p.raw,Buffer.from(" ")]),p.signature,f.trust,f.expected,now)).toThrow();
 expect(()=>verifyErasureApproval(p.raw,p.signature,fixture().trust,f.expected,now)).toThrow();
});
