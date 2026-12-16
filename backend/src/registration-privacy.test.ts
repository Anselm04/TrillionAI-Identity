import { expect, test } from "vitest";
import { passwordlessRegistrationOptions, passwordlessRegistrationReplyIsNeutral, registrationReplyIsNeutral } from "./passwordless.js";

test("only known account-specific registration and cooldown errors keep the neutral receipt", () => {
  expect(registrationReplyIsNeutral("user_already_exists")).toBe(true);
  expect(registrationReplyIsNeutral("over_email_send_rate_limit")).toBe(true);
  for (const code of [undefined, "unexpected_failure", "over_request_rate_limit", "validation_failed"]) {
    expect(registrationReplyIsNeutral(code)).toBe(false);
  }
});

test("passwordless registration neutral replies include duplicate aliases and still create only through the provider", () => {
  expect(passwordlessRegistrationOptions("https://identity.example/verified")).toEqual({
    shouldCreateUser: true,
    emailRedirectTo: "https://identity.example/verified",
  });
  for (const code of ["user_already_exists", "email_exists", "user_already_registered", "over_email_send_rate_limit"]) {
    expect(passwordlessRegistrationReplyIsNeutral(code)).toBe(true);
  }
  expect(passwordlessRegistrationReplyIsNeutral("over_request_rate_limit")).toBe(false);
  expect(passwordlessRegistrationReplyIsNeutral(undefined)).toBe(false);
});
