import { admin } from "./supabase.js";
import { configureBilling } from "./hooks.js";
import { createStripeBilling } from "./stripe-billing.js";
import { readBillingCustomerMapping } from "./billing-customer-mapping.js";

export function initializeStripeBilling(secret: string | undefined): void {
  if (!secret) return;
  if (!/^(sk|rk)_(test|live)_/.test(secret)) throw Error("Invalid Stripe server credential");
  const mode = process.env.STRIPE_EVENT_MODE;
  if(mode && (!["test","live"].includes(mode) || !secret.startsWith("sk_"+mode+"_") && !secret.startsWith("rk_"+mode+"_"))) throw Error("Stripe credential and webhook mode mismatch");
  configureBilling(createStripeBilling(secret, uid => readBillingCustomerMapping(uid,
    (userId, signal) => admin.from("identity_stripe_customers")
      .select("stripe_customer_id").eq("user_id", userId).abortSignal(signal).maybeSingle(),
  )));
}
