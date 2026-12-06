import { expect, test } from "vitest";
import { refreshProviderDeadline } from "./auth-provider-fetch.js";

test("cancels a stalled refresh transport and blocks another request after deadline", async () => {
  let attempts = 0;
  const localProvider = "https://provider.invalid/auth/v1/token";
  const deadline = refreshProviderDeadline(30, async (_input, init) => {
    attempts++;
    expect(init?.redirect).toBe("error");
    const signal = init?.signal;
    if (!signal) throw Error("missing signal");
    return new Promise((_, reject) => {
      const fallback = setTimeout(() => reject(Error("fixture timeout")), 500);
      signal.addEventListener("abort", () => {
        clearTimeout(fallback);
        reject(signal.reason);
      }, { once: true });
    });
  });
  expect((await deadline.request(localProvider)).status).toBe(408);
  expect(deadline.signal.aborted).toBe(true);
  expect((await deadline.request(localProvider)).status).toBe(408);
  expect(attempts).toBe(1);
});
