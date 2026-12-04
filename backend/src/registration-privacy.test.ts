import { expect, test } from "vitest";
import { registrationReplyIsNeutral } from "./passwordless.js";

test("only known account-specific registration and cooldown errors keep the neutral receipt", () => {
  expect(registrationReplyIsNeutral("user_already_exists")).toBe(true);
  expect(registrationReplyIsNeutral("over_email_send_rate_limit")).toBe(true);
  for (const code of [undefined, "unexpected_failure", "over_request_rate_limit", "validation_failed"]) {
    expect(registrationReplyIsNeutral(code)).toBe(false);
  }
});
