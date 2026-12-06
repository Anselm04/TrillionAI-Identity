import {expect,it,vi} from "vitest";
import {runBreachMonitor} from "./breach-monitor.js";
it("continues after failure, reports status, and never overlaps",async()=>{
 const controller=new AbortController(), events:string[]=[];
 let attempts=0,active=0;
 const poll=async()=>{
   expect(active++).toBe(0);
   try{events.push("poll");if(++attempts===1)throw Error("private");}
   finally{active--;}
 };
 await runBreachMonitor({intervalMs:60000,signal:controller.signal,poll,
 report:ok=>events.push(String(ok)),sleep:async()=>{events.push("sleep");if(attempts===2)controller.abort();}});
 expect(events).toEqual(["poll","false","sleep","poll","true","sleep"]);
});
it("rejects unsafe intervals and respects pre-aborted signals",async()=>{
 const c=new AbortController();c.abort();
 const poll=vi.fn(async()=>true),report=vi.fn();
 await expect(runBreachMonitor({intervalMs:1,signal:c.signal,poll,report})).rejects.toThrow();
 await runBreachMonitor({intervalMs:60000,signal:c.signal,poll,report});
 expect(poll).not.toHaveBeenCalled();
 expect(report).not.toHaveBeenCalled();
});
