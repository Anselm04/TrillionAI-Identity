import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { recoveryFactorPreview } from "./mfa-recovery-reset-preview.js";

const factor = {
  id: "615e4311-6836-4c60-8b19-aacc8934663a",
  factor_type: "totp",
  status: "verified",
  secret: "fixture-only",
};

describe("approved recovery inventory", () => {
  it("reports counts without returning provider factor fields", () => {
    expect(recoveryFactorPreview([
      factor,
      { ...factor, id: "fe9f418e-f1be-433a-b0dc-c8cb3dfe0e64", factor_type: "phone" },
    ])).toEqual({ totpCount: 1, otherFactorCount: 1, mfaChanged: false, unlockAuthorized: false });
  });

  it("reads the Supabase Admin MFA inventory using the claimant ID", async () => {
    const claimantId = "ee3704d4-e3c3-4dad-a466-48be5fd05158";
    const calls: string[] = [];
    const client = createClient("https://identity.test", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input, init) => {
          calls.push(`${init?.method} ${String(input)}`);
          return Response.json([factor]);
        },
      },
    });

    const inventory = await client.auth.admin.mfa.listFactors({ userId: claimantId });
    expect(inventory.error).toBeNull();
    expect(recoveryFactorPreview(inventory.data?.factors)).toEqual({
      totpCount: 1, otherFactorCount: 0, mfaChanged: false, unlockAuthorized: false,
    });
    expect(calls).toEqual([`GET https://identity.test/auth/v1/admin/users/${claimantId}/factors`]);
  });

  it("rejects malformed and duplicate provider inventory", () => {
    expect(() => recoveryFactorPreview(null)).toThrow();
    expect(() => recoveryFactorPreview([{ ...factor, status: "unexpected" }])).toThrow();
    expect(() => recoveryFactorPreview([factor, { ...factor, id: factor.id.toUpperCase() }])).toThrow();
  });
});
