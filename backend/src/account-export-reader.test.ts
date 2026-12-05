import { describe, expect, it } from "vitest";
import { createAccountExportReader } from "./account-export-reader.js";

describe("account export adapter boundary", () => {
  it("accepts JSON records and refuses invalid or unserializable adapter responses", async () => {
    const read = createAccountExportReader();
    await expect(read(async () => ({valid:true}))).resolves.toEqual({valid:true});
    const circular: Record<string,unknown> = {};
    circular.again = circular;
    await expect(read(async () => circular)).resolves.toBeNull();
    await expect(read(async () => ({toJSON:()=>"not a record"}))).resolves.toBeNull();
    await expect(read(async () => {throw Error("private detail");})).resolves.toBeNull();
  });

  it("aborts the read and retains the slot until an ignoring adapter settles", async () => {
    const read = createAccountExportReader(8,1);
    let finish!: (value:Record<string,unknown>)=>void;
    let available = true;
    const timedOut = await read(signal => {
      signal.addEventListener("abort",()=>{available=false;},{once:true});
      return new Promise(resolve=>{finish=resolve;});
    });
    expect(timedOut).toBeNull();
    expect(available).toBe(false);
    let overlapped = false;
    await expect(read(async()=>{overlapped=true;return {}; })).resolves.toBeNull();
    expect(overlapped).toBe(false);
    finish({late:true});
    await new Promise(resolve=>setTimeout(resolve,0));
    await expect(read(async()=>({new:true}))).resolves.toEqual({new:true});
  });
});
