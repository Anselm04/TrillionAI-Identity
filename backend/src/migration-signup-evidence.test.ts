import { generateKeyPairSync, sign } from "node:crypto";
import { expect, it } from "vitest";
import { verifyMigrationSignupEvidence } from "./migration-signup-evidence.js";

it("accepts only a fresh signed and exact migration signup manifest",()=>{
  const {publicKey,privateKey}=generateKeyPairSync("ed25519");
  const trust={source:"fixture-source",issuer:"https://identity.example/auth/v1",publicKeyPem:publicKey.export({format:"pem",type:"spki"}).toString()};
  const now=Date.parse("2026-12-06T01:00:00Z");
  const data={version:1,kind:"migration-signup-admissions",source:trust.source,issuer:trust.issuer,
    issuedAt:new Date(now).toISOString(),expiresAt:new Date(now+60000).toISOString(),
    batchId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",emails:["member@example.invalid"]};
  const raw=Buffer.from(JSON.stringify(data));
  const signature=sign(null,raw,privateKey);
  const verified=verifyMigrationSignupEvidence(raw,signature,trust,now);
  expect(verified.emailDigests).toHaveLength(1);
  expect(JSON.stringify(verified)).not.toContain("member@example.invalid");
  expect(()=>verifyMigrationSignupEvidence(raw,signature,trust,now+60000)).toThrow();
  expect(()=>verifyMigrationSignupEvidence(raw,signature,{...trust,source:"other-source"},now)).toThrow();
  expect(()=>verifyMigrationSignupEvidence(Buffer.concat([raw,Buffer.from(" ")]),signature,trust,now)).toThrow();
});
