import {setTimeout as delay} from "node:timers/promises";
export async function runBreachMonitor(options:{
 intervalMs:number; signal:AbortSignal;
 poll:()=>Promise<unknown>; report:(ok:boolean)=>void;
 sleep?:(ms:number,signal:AbortSignal)=>Promise<void>;
}){
 const {intervalMs,signal,poll,report}=options;
 if(!Number.isSafeInteger(intervalMs)||intervalMs<60000||intervalMs>86400000)
   throw Error("Invalid monitor interval");
 const sleep=options.sleep??((ms,s)=>delay(ms,undefined,{signal:s}));
 while(!signal.aborted){
   // Serial, completion-relative scheduling: no overlapping attempts.
   let ok=false;
   try{await poll();ok=true;}catch{/* sanitized status only */}
   report(ok);
   if(signal.aborted)break;
   try{await sleep(intervalMs,signal);}catch(error){if(!signal.aborted)throw error;}
 }
}
