type QueryCustomer = (userId: string, signal: AbortSignal) =>
  PromiseLike<{ data: unknown; error: unknown }>;

export async function readBillingCustomerMapping(userId: string, query: QueryCustomer,
  deadlineMs = 4000): Promise<string | null> {
  const signal = AbortSignal.timeout(deadlineMs);
  try {
    const {data, error} = await query(userId, signal);
    if (error !== null || signal.aborted) throw Error("billing_customer_lookup_failed");
    if (data === null) return null;
    if (typeof data === "object" && "stripe_customer_id" in data &&
        Object.hasOwn(data,"stripe_customer_id") &&
        typeof data.stripe_customer_id === "string" && /^cus_[A-Za-z0-9]+$/.test(data.stripe_customer_id)) {
      return data.stripe_customer_id;
    }
  } catch {
    throw Error("billing_customer_lookup_failed");
  }
  throw Error("billing_customer_lookup_failed");
}
