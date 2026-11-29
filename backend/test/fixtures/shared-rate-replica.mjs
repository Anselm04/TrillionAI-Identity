// Each replica imports the real app with its own process-local limiter.
const providerOrigin = new URL(process.env.SUPABASE_URL).origin;
const provider = process.env.TEST_POSTGREST_URL;
const fetchOverLoopback = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(input);
  if (url.origin !== providerOrigin || !url.pathname.startsWith("/rest/v1/rpc/")) {
    throw new Error("Unexpected outbound request in offline rate qualification");
  }
  return fetchOverLoopback(new URL(url.pathname + url.search, provider), {
    ...options,
    redirect: "error",
  });
};

const { app } = await import("../../src/server.ts");
const server = app.listen(0, "127.0.0.1", () => {
  process.send(server.address().port);
});
process.once("disconnect", () => server.close());
