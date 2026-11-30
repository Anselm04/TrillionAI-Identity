import { expect, test } from "vitest";
import { verifiedContact } from "./verified-contact.js";

test("phone-only account access requires explicit opt-in and provider confirmation", () => {
  const phone = { phone: "+15551234567", phone_confirmed_at: "2026-01-01T00:00:00Z" };
  expect(verifiedContact(phone, false)).toBeNull();
  expect(verifiedContact({ phone: phone.phone }, true)).toBeNull();
  expect(verifiedContact(phone, true)).toEqual({ phone: phone.phone });
  expect(verifiedContact({ ...phone, email: "pending@example.test" }, true)).toBeNull();
  expect(verifiedContact({ email: "confirmed@example.test", email_confirmed_at: phone.phone_confirmed_at }, false))
    .toEqual({ email: "confirmed@example.test" });
});
