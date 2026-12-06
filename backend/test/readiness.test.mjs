import test from "node:test";
import assert from "node:assert/strict";
import {authHealthReceipt,createReadinessCheck} from "../src/readiness.ts";
test("fresh successful and unsuccessful probes",async()=>{
 let calls=0;const check=createReadinessCheck(async()=>++calls===1);
 assert.equal(await check(),true);assert.equal(await check(),false);assert.equal(calls,2);
});
test("rejections and synchronous exceptions fail closed",async()=>{
 const rejected=createReadinessCheck(async()=>{throw Error("provider detail")});
 const thrown=createReadinessCheck(()=>{throw Error("provider detail")});
 assert.equal(await rejected(),false);assert.equal(await thrown(),false);
});
test("concurrent callers share one active probe",async()=>{
 let calls=0,release;const check=createReadinessCheck(()=>{calls++;return new Promise(r=>release=r);});
 const a=check(),b=check();assert.equal(a,b);await Promise.resolve();assert.equal(calls,1);
 release(true);assert.equal(await a,true);assert.equal(await b,true);
});
test("deadline aborts and holds slot for non-cooperative probe",async()=>{
 let calls=0,release,signal;
 const check=createReadinessCheck(s=>{calls++;signal=s;return calls===1?new Promise(r=>release=r):Promise.resolve(true);},15);
 const first=check();assert.equal(await first,false);assert.equal(signal.aborted,true);
 for(let i=0;i<50;i++)assert.equal(await check(),false);
 assert.equal(calls,1);release(true);
 await new Promise(r=>setImmediate(r));
 assert.equal(await check(),true);assert.equal(calls,2);
});
test("invalid deadline rejected",()=>assert.throws(()=>createReadinessCheck(async()=>true,0)));

test("one actual readiness probe emits once to its observer, even with shared callers",async()=>{
 const observations=[];
 let finish;
 const check=createReadinessCheck(()=>new Promise(resolve=>{finish=resolve;}),1000,ok=>observations.push(ok));
 const first=check(), second=check();
 await Promise.resolve();
 finish(false);
 assert.deepEqual(await Promise.all([first,second]),[false,false]);
 assert.deepEqual(observations,[false]);
});

test("Auth health accepts a split UTF-8 receipt and cancels an oversized stream",async()=>{
 const bytes=new TextEncoder().encode(JSON.stringify({name:"GoTrue",version:"développeur"}));
 const split=bytes.indexOf(0xc3)+1;
 assert.ok(split>0);
 const valid=new ReadableStream({start(stream){
  stream.enqueue(bytes.subarray(0,split));
  stream.enqueue(bytes.subarray(split));
  stream.close();
 }});
 const headers={"content-type":"application/json; charset=utf-8"};
 assert.equal(await authHealthReceipt(new Response(valid,{headers})),true);

 let cancelled=false;
 const oversized=new ReadableStream({
  start(stream){stream.enqueue(new Uint8Array(4097));},
  cancel(){cancelled=true;},
 });
 assert.equal(await authHealthReceipt(new Response(oversized,{headers})),false);
 assert.equal(cancelled,true);
});
