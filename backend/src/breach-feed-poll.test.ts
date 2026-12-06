import {generateKeyPairSync,sign} from "node:crypto";
import {expect,it,vi} from "vitest";
import {pollBreachFeed} from "./breach-feed-poll.js";
function fixture(){
 const {publicKey,privateKey}=generateKeyPairSync("ed25519");
 const trust={source:"fixture-feed",issuer:"https://identity.example/auth/v1",publicKeyPem:publicKey.export({type:"spki",format:"pem"}).toString(),maxAgeSeconds:3600};
 const now=Date.now();
 const raw=Buffer.from(JSON.stringify({version:1,kind:"credential-breach",source:trust.source,issuer:trust.issuer,userId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",observedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+60000).toISOString(),evidenceSha256:"a".repeat(64)}));
 const body=JSON.stringify({version:1,entries:[{packet:raw.toString("base64"),signature:sign(null,raw,privateKey).toString("base64")}]});
 return {trust,body};
}
it("polls only configured HTTPS and records a signed batch",async()=>{
 const f=fixture(),record=vi.fn(async()=>true);
 const transport=vi.fn(async()=>new Response(f.body,{headers:{"content-type":"application/json"}}));
 expect(await pollBreachFeed("https://feed.example/batch",f.trust,record,transport)).toEqual({verified:1,recorded:1});
 expect(transport).toHaveBeenCalledWith(new URL("https://feed.example/batch"),expect.objectContaining({redirect:"error"}));
 expect(record).toHaveBeenCalledTimes(1);
});
it("rejects insecure URLs, errors, oversized responses and unsigned content",async()=>{
 const f=fixture(),record=vi.fn(async()=>true);
 const transport=vi.fn(async()=>new Response("{}",{status:503}));
 await expect(pollBreachFeed("http://feed.example",f.trust,record,transport)).rejects.toThrow();
 expect(transport).not.toHaveBeenCalled();
 await expect(pollBreachFeed("https://feed.example",f.trust,record,transport)).rejects.toThrow();
 for(const body of ["x".repeat(1_120_001),"{}"]){
   await expect(pollBreachFeed("https://feed.example",f.trust,record,async()=>new Response(body,{headers:{"content-type":"application/json"}}))).rejects.toThrow();
 }
 expect(record).not.toHaveBeenCalled();
});
