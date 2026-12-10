import { describe, expect, it, vi } from "vitest";
import { createRefreshSingleFlight } from "./refresh-single-flight.js";

describe("local concurrent provider refresh", () => {
  it("coalesces overlapping rotations but never reuses a completed credential", async () => {
    const run = createRefreshSingleFlight();
    let release!: (value: string) => void;
    const rotate = vi.fn(() => new Promise<string>(resolve => { release = resolve; }));
    const a = run("credential-a", rotate);
    const b = run("credential-a", rotate);
    await Promise.resolve();
    expect(rotate).toHaveBeenCalledTimes(1);
    release("rotated");
    expect(await Promise.all([a,b])).toEqual(["rotated","rotated"]);
    expect(await run("credential-a", async () => "fresh")).toBe("fresh");
  });
  it("isolates different credentials and removes failed flights", async () => {
    const run = createRefreshSingleFlight();
    const failed = run("a", async () => { throw new Error("unavailable"); });
    const other = run("b", async () => "other");
    await expect(failed).rejects.toThrow("unavailable");
    await expect(other).resolves.toBe("other");
    await expect(run("a", async () => "retried")).resolves.toBe("retried");
  });
});
