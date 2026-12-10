import { createHash } from "node:crypto";

/** Coalesce only overlapping requests in this process; never retain a completed
 * credential or skip the caller's separate account/session validation.
 * Distributed coordination is deliberately outside this local contract.
 */
export function createRefreshSingleFlight() {
  const pending = new Map<string, Promise<unknown>>();
  return function run<T>(credential: string, rotate: () => Promise<T>): Promise<T> {
    const key = createHash("sha256").update(credential).digest("hex");
    const existing = pending.get(key);
    if (existing) return existing as Promise<T>;
    const flight = Promise.resolve().then(rotate).finally(() => {
      if (pending.get(key) === flight) pending.delete(key);
    });
    pending.set(key, flight);
    return flight;
  };
}
