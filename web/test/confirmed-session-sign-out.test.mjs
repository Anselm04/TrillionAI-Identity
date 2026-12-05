import assert from "node:assert/strict";
import test from "node:test";
import {confirmScopedSignOut} from "../src/confirmed-session-sign-out.ts";

test("other-session confirmation never clears current local sign-in",async()=>{
  let clears=0;
  const result=await confirmScopedSignOut({
    scope:"others",isCurrent:()=>true,request:async scope=>({scope}),clearLocal:async()=>{clears++;},
  });
  assert.equal(result,"others");
  assert.equal(clears,0);
});

test("late global results cannot clear a replacement account",async()=>{
  let clears=0,current=true,finish;
  const pending=confirmScopedSignOut({
    scope:"global",isCurrent:()=>current,request:()=>new Promise(resolve=>{finish=resolve;}),
    clearLocal:async()=>{clears++;},
  });
  current=false;
  finish({scope:"global"});
  assert.equal(await pending,"superseded");
  assert.equal(clears,0);
});

test("wrong scope is not success and local sign-out failure remains uncertain",async()=>{
  await assert.rejects(confirmScopedSignOut({
    scope:"global",isCurrent:()=>true,request:async()=>({scope:"others"}),clearLocal:async()=>assert.fail(),
  }),/could not be confirmed/);
  assert.equal(await confirmScopedSignOut({
    scope:"global",isCurrent:()=>true,request:async scope=>({scope}),
    clearLocal:async()=>{throw Error("local synthetic failure");},
  }),"local-unconfirmed");
});
