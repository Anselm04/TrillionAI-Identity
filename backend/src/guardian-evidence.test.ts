import {generateKeyPairSync,sign} from "node:crypto";
import {expect,it} from "vitest";
import {verifyEligibilityEvidence} from "./guardian-evidence.js";
const now=Date.parse("2026-12-06T01:00:00Z");
function fixture(){
 const age=generateKeyPairSync("ed25519"),guardian=generateKeyPairSync("ed25519");
 const trust={issuer:"https://identity.example/auth/v1",policyVersion:"fixture-v1",
 ageKeyPem:age.publicKey.export({type:"spki",format:"pem"}).toString(),
 guardianKeyPem:guardian.publicKey.export({type:"spki",format:"pem"}).toString(),maxValiditySeconds:3600};
 const common={version:1,issuer:trust.issuer,policyVersion:trust.policyVersion,emailSha256:"a".repeat(64),
 accountId:null,issuedAt:new Date(now-1000).toISOString(),validUntil:new Date(now+60000).toISOString()};
 const a={...common,kind:"age-classification",classification:"minor",evidenceSha256:"b".repeat(64)};
 const g={...common,kind:"guardian-authorization",ageEvidenceSha256:a.evidenceSha256,
 guardianEvidenceSha256:"c".repeat(64),consent:true,validUntil:new Date(now+30000).toISOString()};
 function packets(overrides:Record<string,unknown>={}){
  const ar=Buffer.from(JSON.stringify(a)),gr=Buffer.from(JSON.stringify({...g,...overrides}));
  return {age:ar,ageSignature:sign(null,ar,age.privateKey),guardian:gr,guardianSignature:sign(null,gr,guardian.privateKey)};
 }
 return {trust,packets};
}
it("binds independently verified guardian consent to the exact eligibility subject and shorter lifetime",()=>{
 const f=fixture();
 expect(verifyEligibilityEvidence(f.packets(),f.trust,now)).toMatchObject({classification:"minor",
 guardianEvidenceSha256:"c".repeat(64),validUntil:new Date(now+30000).toISOString()});
});
it("rejects absent, mismatched, expired, tampered or same-authority guardian evidence",()=>{
 const f=fixture(),p=f.packets();
 for(const input of [{age:p.age,ageSignature:p.ageSignature},f.packets({emailSha256:"d".repeat(64)}),
 f.packets({validUntil:new Date(now).toISOString()}),{...p,guardian:Buffer.concat([p.guardian,Buffer.from(" ")])}]){
   expect(()=>verifyEligibilityEvidence(input,f.trust,now)).toThrow();
 }
 expect(()=>verifyEligibilityEvidence(p,{...f.trust,guardianKeyPem:f.trust.ageKeyPem},now)).toThrow();
});
