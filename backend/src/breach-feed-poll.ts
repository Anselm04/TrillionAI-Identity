import { processBreachBatch } from "./breach-feed-batch.js";
import type { BreachTrust } from "./breach-feed.js";
const LIMIT=1_120_000;
export async function pollBreachFeed(endpoint:string,trust:BreachTrust,
 record:(userId:string,source:string,digest:string,observedAt:string)=>Promise<unknown>,
 fetcher:typeof fetch=fetch){
 const url=new URL(endpoint);
 if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash)
   throw Error("Invalid approved feed endpoint");
 const signal=AbortSignal.timeout(15000);
 const res=await fetcher(url,{method:"GET",redirect:"error",cache:"no-store",signal,
   headers:{accept:"application/json"}});
 if(res.status!==200||!res.body||res.headers.get("content-type")?.split(";")[0]?.trim()!=="application/json"){
   await res.body?.cancel();
   throw Error("Feed unavailable");
 }
 const length=res.headers.get("content-length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>LIMIT)){
   await res.body.cancel();throw Error("Feed too large");
 }
 const reader=res.body.getReader();
 const chunks:Buffer[]=[];
 let size=0;
 try{
   while(true){
     const {done,value}=await reader.read();
     if(done)break;
     size+=value.byteLength;
     if(size>LIMIT)throw Error("Feed too large");
     chunks.push(Buffer.from(value));
   }
 }catch(error){await reader.cancel().catch(()=>{});throw error;}
 finally{reader.releaseLock();}
 return processBreachBatch(Buffer.concat(chunks,size),trust,record);
}
