import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";

const endpoint = "/v1/service-credentials/introspect";
const fixture = new URL("./fixtures/shared-rate-replica.mjs", import.meta.url);
const credential = "tai_sk_" + "ab".repeat(32);
const digest = createHash("sha256").update(credential).digest("hex");
const credentialId = "8a3aa5a2-db0c-40cd-9b30-60616e75f312";
const timeout = 5_000;

test("shared IP and verified credential quotas apply across Identity replicas", { timeout: 30_000 }, async t => {
  const counters = new Map([
    ["identity_rate_hit", new Map()],
    ["identity_rate_rolling_hit", new Map()],
  ]);
  const calls = [];
  let rollingUnavailableFor;

  // Simulate only the PostgREST boundary. SQL semantics are qualified separately.
  const provider = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      const rpc = req.url.split("/").at(-1);
      calls.push(rpc);
      res.setHeader("Content-Type", "application/json");
      if (rpc === "identity_introspect_service_credential") {
        res.end(JSON.stringify(body.p_digest === digest ? { credential_id: credentialId } : null));
        return;
      }
      const bucket = counters.get(rpc);
      assert.ok(bucket);
      assert.match(body.p_key, /^[0-9a-f]{64}$/);
      if (rpc === "identity_rate_rolling_hit" && (rollingUnavailableFor === null || rollingUnavailableFor === body.p_key)) {
        res.writeHead(503).end(JSON.stringify({ message: "offline test outage" }));
        return;
      }
      const hits = (bucket.get(body.p_key) ?? 0) + 1;
      bucket.set(body.p_key, hits);
      res.end(JSON.stringify({
        allowed: hits <= 20,
        remaining: Math.max(0, 20 - hits),
        reset_epoch: Math.floor(Date.now() / 1000) + 60,
      }));
    } catch (error) {
      t.diagnostic(String(error));
      res.writeHead(500).end();
    }
  });
  t.after(() => new Promise(resolve => {
    provider.close(resolve);
    provider.closeAllConnections();
  }));
  provider.listen(0, "127.0.0.1");
  await once(provider, "listening", { signal: AbortSignal.timeout(timeout) });

  async function startReplica() {
    const child = fork(fixture, {
      execArgv: ["--import", "tsx"],
      env: {
        PATH: process.env.PATH,
        NODE_ENV: "test",
        APP_URL: "https://app.invalid",
        SUPABASE_URL: "https://supabase.invalid",
        SUPABASE_PUBLISHABLE_KEY: "offline-public-key",
        SUPABASE_SERVICE_ROLE_KEY: "offline-service-role-key",
        TRUST_PROXY_HOPS: "1",
        IDENTITY_RATE_MODE: "shared",
        IDENTITY_RATE_SECRET: "offline-shared-rate-secret-is-long-enough",
        TEST_POSTGREST_URL: `http://127.0.0.1:${provider.address().port}`,
      },
    });
    const closed = new Promise(resolve => child.once("close", resolve));
    t.after(async () => {
      child.kill("SIGKILL");
      await closed;
    });
    const [port] = await Promise.race([
      once(child, "message", { signal: AbortSignal.timeout(timeout) }),
      closed.then(code => { throw new Error(`Replica closed during startup with exit code ${code}`); }),
    ]);
    return `http://127.0.0.1:${port}`;
  }
  const replicas = await Promise.all([startReplica(), startReplica()]);

  async function introspect(replica, ip, bearer) {
    const headers = { "X-Forwarded-For": ip };
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    const response = await fetch(replicas[replica] + endpoint, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(timeout),
    });
    return {
      status: response.status,
      body: await response.json(),
      retryAfter: response.headers.get("Retry-After"),
    };
  }

  const invalid = { status: 401, body: { error: "invalid_service_credential" }, retryAfter: null };
  const assertLimited = result => {
    assert.equal(result.status, 429);
    assert.deepEqual(result.body, { error: "too_many_requests" });
    assert.match(result.retryAfter, /^[1-9][0-9]*$/);
    assert.ok(Number(result.retryAfter) <= 900);
  };

  // Each replica sees only ten requests from this source. The shared bucket sees twenty.
  for (let i = 0; i < 20; i++) {
    assert.deepEqual(await introspect(i % 2, "192.0.2.1"), invalid);
  }
  assertLimited(await introspect(1, "192.0.2.1", credential));
  assert.ok(!calls.includes("identity_introspect_service_credential"));

  const beforeUnverified = calls.length;
  assert.deepEqual(await introspect(0, "192.0.2.2", "tai_sk_" + "00".repeat(32)), invalid);
  assert.deepEqual(calls.slice(beforeUnverified), [
    "identity_rate_hit", "identity_rate_rolling_hit", "identity_introspect_service_credential",
  ]);

  // Distinct source quotas leave the verified credential bucket as the shared limit.
  for (let i = 0; i < 20; i++) {
    const result = await introspect(i % 2, `198.51.100.${i + 1}`, credential);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { active: true, credential_id: credentialId });
  }
  // Model a fixed-window rollover while the credential's recent hits still count.
  counters.get("identity_rate_hit").clear();
  assertLimited(await introspect(1, "198.51.100.21", credential));

  rollingUnavailableFor = null;
  const beforeIpOutage = calls.length;
  const unavailable = { status: 503, body: { error: "rate_limit_unavailable" }, retryAfter: null };
  assert.deepEqual(await introspect(0, "203.0.113.1", credential), unavailable);
  assert.deepEqual(calls.slice(beforeIpOutage), ["identity_rate_hit", "identity_rate_rolling_hit"]);

  // An RPC failure after authoritative validation must withhold the active response.
  rollingUnavailableFor = [...counters.get("identity_rate_rolling_hit")].find(([, hits]) => hits === 21)?.[0];
  assert.ok(rollingUnavailableFor);
  const beforeOutage = calls.length;
  assert.deepEqual(await introspect(0, "203.0.113.2", credential), unavailable);
  assert.deepEqual(calls.slice(beforeOutage), [
    "identity_rate_hit", "identity_rate_rolling_hit", "identity_introspect_service_credential",
    "identity_rate_hit", "identity_rate_rolling_hit",
  ]);
});
