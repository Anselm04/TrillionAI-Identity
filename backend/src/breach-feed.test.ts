import { generateKeyPairSync, sign } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import { ingestBreachPacket, verifyBreachPacket } from "./breach-feed.js";
const now = Date.parse("2026-12-06T01:00:00Z");
function fixture() {
  const {publicKey,privateKey}=generateKeyPairSync("ed25519");
  const trust={source:"fixture-feed",issuer:"https://identity.example/auth/v1",
    publicKeyPem:publicKey.export({type:"spki",format:"pem"}).toString(),maxAgeSeconds:3600};
  const packet={version:1,kind:"credential-breach",source:trust.source,issuer:trust.issuer,
    userId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",observedAt:new Date(now-1000).toISOString(),
    expiresAt:new Date(now+60000).toISOString(),evidenceSha256:"a".repeat(64)};
  const raw=Buffer.from(JSON.stringify(packet));
  return {trust,packet,raw,signature:sign(null,raw,privateKey),privateKey};
}
describe("independent breach feed",()=>{
  it("verifies and records only the signed subject and evidence",async()=>{
    const f=fixture(), record=vi.fn(async()=>true);
    expect(await ingestBreachPacket(f.raw,f.signature,f.trust,record,now)).toMatch(/^[a-f0-9]{64}$/);
    expect(record).toHaveBeenCalledWith(f.packet.userId,f.packet.source,f.packet.evidenceSha256,f.packet.observedAt);
  });
  it("rejects modified, expired, wrongly scoped and extra fields before recording",async()=>{
    const f=fixture(), record=vi.fn(async()=>true);
    await expect(ingestBreachPacket(Buffer.concat([f.raw,Buffer.from(" ")]),f.signature,f.trust,record,now)).rejects.toThrow();
    expect(()=>verifyBreachPacket(f.raw,f.signature,f.trust,now+60000)).toThrow();
    expect(()=>verifyBreachPacket(f.raw,f.signature,{...f.trust,source:"other-feed"},now)).toThrow();
    const extra=Buffer.from(JSON.stringify({...f.packet,password:"synthetic"}));
    expect(()=>verifyBreachPacket(extra,sign(null,extra,f.privateKey),f.trust,now)).toThrow();
    expect(record).not.toHaveBeenCalled();
  });
  it("fails closed for ambiguous or rejected database results",async()=>{
    const f=fixture();
    for(const result of [false,null,{recorded:true}])
      await expect(ingestBreachPacket(f.raw,f.signature,f.trust,async()=>result,now)).rejects.toThrow();
  });
});
