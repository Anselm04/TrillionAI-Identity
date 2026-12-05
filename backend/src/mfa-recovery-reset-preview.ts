import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

/** Only this read uses the caller's remaining preview deadline. */
export async function loadRecoveryFactorPreview(
  providerUrl: string, serviceKey: string, userId: string, signal: AbortSignal,
) {
  signal.throwIfAborted();
  const timedOut = () => Response.json({ message: "Provider deadline elapsed" }, { status: 408 });
  const client = createClient(providerUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input, init) => {
      if (signal.aborted) return timedOut();
      try {
        return await fetch(input, { ...init, redirect: "error", signal });
      } catch (error) {
        if (signal.aborted) return timedOut();
        throw error;
      }
    } },
  });
  const inventory = await client.auth.admin.mfa.listFactors({ userId });
  signal.throwIfAborted();
  if (inventory.error) throw inventory.error;
  return recoveryFactorPreview(inventory.data.factors);
}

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
