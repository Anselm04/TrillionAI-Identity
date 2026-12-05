import {expect,test} from "vitest";
import {createReadinessTransitions,type ReadinessEvent} from "./readiness-events.js";

test("private events require two consecutive observations and cannot repeat within a state",()=>{
  const events:ReadinessEvent[]=[];
  const observe=createReadinessTransitions(event=>events.push(event));
  for (const ready of [true,false,true,false,false,false,true,false,true,true,true]) observe(ready);
  expect(events).toEqual(["identity_readiness_unavailable","identity_readiness_restored"]);
});

test("an initially unhealthy process reports an outage and recovers even when the logger throws",()=>{
  const events:ReadinessEvent[]=[];
  const observe=createReadinessTransitions(event=>{events.push(event);throw Error("private failure");});
  for (const ready of [false,false,false,true,true]) observe(ready);
  expect(events).toEqual(["identity_readiness_unavailable","identity_readiness_restored"]);
});
