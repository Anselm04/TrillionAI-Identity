import { describe, expect, it, vi } from "vitest";
import { createPasswordDenialSignal, passwordDenialSignalKey } from "./password-denial-signal.js";
import { rateKey } from "./shared-rate.js";

const secret = "fixture-only-secret-for-password-observations";
const source = "192.0.2.25";
const denial = {status:400, code:"invalid_credentials"};
const now = Math.floor(Date.now()/1000)+60;
const count = (remaining: number, allowed = true) => ({allowed,remaining,reset_epoch:now});

describe("optional repeated password denials signal",()=>{
  it("uses an isolated digest and emits one fixed event on reaching the threshold",async()=>{
    const hit=vi.fn()
      .mockResolvedValueOnce(count(16)).mockResolvedValueOnce(count(15))
      .mockResolvedValueOnce(count(14)).mockResolvedValueOnce(count(0,false));
    const emit=vi.fn();
    const observe=createPasswordDenialSignal(hit,emit);
    for(let n=0;n<4;n++)await observe(secret,source,denial);
    const key=passwordDenialSignalKey(secret,source);
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(key).not.toBe(rateKey(secret,source));
    expect(key).not.toBe(passwordDenialSignalKey(secret,"192.0.2.26"));
    expect(hit.mock.calls).toEqual([[key],[key],[key],[key]]);
    expect(emit.mock.calls).toEqual([["identity.repeated_password_denials"]]);
  });

  it("ignores operational and noncredential outcomes and tolerates an observation outage",async()=>{
    const hit=vi.fn().mockRejectedValueOnce(Error("synthetic store outage")).mockResolvedValueOnce(null);
    const emit=vi.fn();
    const observe=createPasswordDenialSignal(hit,emit);
    for(const error of [null,{status:400,code:"captcha_failed"},{status:400,code:"email_not_confirmed"},
      {status:503,code:"invalid_credentials"},{status:429},{status:0}])await observe(secret,source,error);
    expect(hit).not.toHaveBeenCalled();
    await expect(observe(secret,source,denial)).resolves.toBeUndefined();
    await expect(observe(secret,source,denial)).resolves.toBeUndefined();
    expect(emit).not.toHaveBeenCalled();
  });
});
