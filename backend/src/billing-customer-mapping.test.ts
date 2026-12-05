import { describe, expect, it } from "vitest";
import { readBillingCustomerMapping } from "./billing-customer-mapping.js";
import { createStripeBilling } from "./stripe-billing.js";

describe("billing customer mapping", () => {
  it("distinguishes confirmed absence from an acknowledged customer mapping", async () => {
    const result = await readBillingCustomerMapping("fixture-user", async (userId, signal) => {
      expect(userId).toBe("fixture-user");
      expect(signal.aborted).toBe(false);
      return {data:{stripe_customer_id:"cus_test123"},error:null};
    });
    expect(result).toBe("cus_test123");
    await expect(readBillingCustomerMapping("fixture-user", async () => ({data:null,error:null})))
      .resolves.toBeNull();
  });

  it("does not mistake an invalid projection or a source error for an unmapped account", async () => {
    for (const data of [undefined, {}, [], {stripe_customer_id:null}, {stripe_customer_id:"bad"}]) {
      await expect(readBillingCustomerMapping("fixture-user", async () => ({data,error:null})))
        .rejects.toThrow("billing_customer_lookup_failed");
    }
    await expect(readBillingCustomerMapping("fixture-user", async () => ({data:null,error:"private diagnostic"})))
      .rejects.toThrow("billing_customer_lookup_failed");
  });

  it("a mapping failure never consults Stripe", async () => {
    let stripeRequests = 0;
    const billing = createStripeBilling("fixture-only",
      userId => readBillingCustomerMapping(userId, async () => ({data:{},error:null})),
      async () => { stripeRequests++; throw Error("unexpected request"); });
    await expect(billing.listSubscriptions("fixture-user")).rejects.toThrow("billing_customer_lookup_failed");
    await expect(billing.cancelSubscription("fixture-user","sub_fixture")).rejects.toThrow("billing_customer_lookup_failed");
    expect(stripeRequests).toBe(0);
  });

  it("discards a late mapping after abort",async()=>{
    await expect(readBillingCustomerMapping("fixture-user", async (_id,signal) => {
      await new Promise(resolve => setTimeout(resolve,30));
      expect(signal.aborted).toBe(true);
      return {data:{stripe_customer_id:"cus_late123"},error:null};
    },5)).rejects.toThrow("billing_customer_lookup_failed");
  });
});
