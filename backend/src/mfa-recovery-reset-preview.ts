import { z } from "zod";

const factorsResponse = z.array(z.object({
  id: z.string().uuid(),
  factor_type: z.string().min(1),
  status: z.enum(["verified", "unverified"]),
}));

/** Summarize the provider's factor inventory without returning identifiers or secrets. */
export function recoveryFactorPreview(inventory: unknown) {
  const factors = factorsResponse.parse(inventory);
  if (new Set(factors.map(factor => factor.id.toLowerCase())).size !== factors.length) {
    throw Error("Duplicate provider factor");
  }
  const totpCount = factors.filter(factor => factor.factor_type === "totp").length;
  return {
    totpCount,
    otherFactorCount: factors.length - totpCount,
    mfaChanged: false,
    unlockAuthorized: false,
  } as const;
}
