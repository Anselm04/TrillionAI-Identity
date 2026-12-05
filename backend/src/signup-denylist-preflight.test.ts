import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { maximumSignupDenylistBytes, validateSignupDenylist } from "./signup-denylist-preflight.js";

const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const check = (text: string) => {
  const bytes = Buffer.from(text);
  return validateSignupDenylist(bytes, digest(bytes));
};

describe("approved signup denylist preflight", () => {
  it("accepts sorted exact DNS names, including ASCII internationalized form", () => {
    const text = "disposable.example\nmail.disposable.example\nxn--bcher-kva.example\n";
    expect(check(text)).toEqual({domainCount:3,sha256:digest(Buffer.from(text))});
  });

  it.each(["", "\n", "a.example", "a.example\n\n", "a.example\r\n", "a.example\nA.example\n",
    "*.example\n", "a.example.\n", "a.example\na.example\n", "b.example\na.example\n",
    "https://a.example\n", "x@y.example\n", "a..example\n", "a-.example\n",
    "bücher.example\n", "a.example\0\n", " a.example\n", "a.example\t\n",
    "a".repeat(64)+".example\n",
  ])("rejects a noncanonical snapshot", input => {
    expect(() => check(input)).toThrow();
  });

  it("does not accept a changed list or unbounded input", () => {
    expect(() => validateSignupDenylist(Buffer.from("b.example\n"),digest(Buffer.from("a.example\n")))).toThrow();
    expect(() => validateSignupDenylist(Buffer.alloc(maximumSignupDenylistBytes+1),digest(Buffer.from("")))).toThrow();
    expect(() => check(Array.from({length:50001},(_,i)=>"d"+String(i).padStart(5,"0")+".example").join("\n")+"\n")).toThrow();
  });
});
