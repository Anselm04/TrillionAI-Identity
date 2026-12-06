import { verifyBreachPacket, type BreachTrust } from "./breach-feed.js";
import { z } from "zod";
const entry=z.strictObject({packet:z.string().min(1).max(10924),signature:z.string().length(88)});
const envelope=z.strictObject({version:z.literal(1),entries:z.array(entry).max(100)});
function decode(value:string,max:number){
  const bytes=Buffer.from(value,"base64");
  if(!bytes.length||bytes.length>max||bytes.toString("base64")!==value)
    throw Error("Invalid feed encoding");
  return bytes;
}
export async function processBreachBatch(raw:Buffer,trust:BreachTrust,
  record:(userId:string,source:string,digest:string,observedAt:string)=>Promise<unknown>,
  now=Date.now()){
  if(!raw.length||raw.length>1_120_000) throw Error("Invalid batch size");
  const batch=envelope.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)));
  // Validate the entire batch before any recording; replay is handled by the RPC.
  const packets=batch.entries.map(e=>verifyBreachPacket(decode(e.packet,8192),decode(e.signature,64),trust,now));
  const unique=new Map<string,(typeof packets)[number]>();
  for(const p of packets){
    const prior=unique.get(p.evidenceSha256);
    if(prior && (prior.userId!==p.userId||prior.observedAt!==p.observedAt))
      throw Error("Conflicting evidence in batch");
    unique.set(p.evidenceSha256,p);
  }
  for(const p of unique.values()){
    if(await record(p.userId,p.source,p.evidenceSha256,p.observedAt)!==true)
      throw Error("Batch recording not confirmed; retry identical evidence");
  }
  return {verified:packets.length,recorded:unique.size};
}
