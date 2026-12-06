import {generateKeyPairSync,sign} from "node:crypto";
import {expect,it,vi} from "vitest";
import {processBreachBatch} from "./breach-feed-batch.js";
const now=Date.parse("2026-12-06T01:00:00Z");
function fixture(){
 const {publicKey,privateKey}=generateKeyPairSync("ed25519");
 const trust={source:"fixture-feed",issuer:"https://identity.example/auth/v1",publicKeyPem:publicKey.export({type:"spki",format:"pem"}).toString(),maxAgeSeconds:3600};
 function entry(userId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"){
   const raw=Buffer.from(JSON.stringify({version:1,kind:"credential-breach",source:trust.source,issuer:trust.issuer,userId,observedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+60000).toISOString(),evidenceSha256:"a".repeat(64)}));
   return {packet:raw.toString("base64"),signature:sign(null,raw,privateKey).toString("base64")};
 }
 return {trust,entry};
}
const batch=(entries:unknown[])=>Buffer.from(JSON.stringify({version:1,entries}));
it("deduplicates authenticated evidence",async()=>{
 const f=fixture(),e=f.entry(),record=vi.fn(async()=>true);
 expect(await processBreachBatch(batch([e,e]),f.trust,record,now)).toEqual({verified:2,recorded:1});
 expect(record).toHaveBeenCalledTimes(1);
});
it("validates all packets before writes and rejects conflicting subjects",async()=>{
 const f=fixture(),e=f.entry(),record=vi.fn(async()=>true);
 await expect(processBreachBatch(batch([e,{...e,signature:"A".repeat(88)}]),f.trust,record,now)).rejects.toThrow();
 await expect(processBreachBatch(batch([e,f.entry("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")]),f.trust,record,now)).rejects.toThrow();
 await expect(processBreachBatch(batch(Array(101).fill(e)),f.trust,record,now)).rejects.toThrow();
 expect(record).not.toHaveBeenCalled();
});
it("rejects missing database acknowledgement",async()=>{
 const f=fixture();
 await expect(processBreachBatch(batch([f.entry()]),f.trust,async()=>false,now)).rejects.toThrow();
});
