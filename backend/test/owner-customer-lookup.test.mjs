import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { register } from "tsx/esm/api";

test("owner lookup accepts a single exact selector and releases only the customer UUID", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test", APP_URL: "https://product.invalid", SUPABASE_URL: "https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY: "fixture-public", SUPABASE_SERVICE_ROLE_KEY: "fixture-service",
    IDENTITY_RATE_MODE: "local", IDENTITY_OWNER_CUSTOMER_LOOKUP: "true",
  });
  const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const session = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const customer = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const token = (timestamp) => "header." + Buffer.from(JSON.stringify({
    sub: actor, session_id: session, aal: "aal2", amr: [{ method: "totp", timestamp }],
  })).toString("base64url") + ".fixture";
  const fresh = Math.floor(Date.now() / 1000);
  const initialFetch = globalThis.fetch;
  const requests = [];
  let role = "owner";
  let value = customer;
  let unavailable = false;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://provider.invalid");
    switch (url.pathname) {
      case "/auth/v1/user":
        return Response.json({ id: actor, email: "owner@example.test",
          email_confirmed_at: "2026-12-05T10:00:00Z",
          factors: [{ id: "fixture-totp", factor_type: "totp", status: "verified" }] });
      case "/rest/v1/rpc/identity_session_active":
        return Response.json(true);
      case "/rest/v1/identity_global_roles":
        return Response.json([{ role }]);
      case "/rest/v1/rpc/identity_owner_lookup_customer":
        requests.push(JSON.parse(init.body));
        return unavailable ? Response.json({code:"fixture_failure"}, {status:500}) : Response.json(value);
      default:
        assert.fail("Unexpected provider route");
    }
  };
  t.after(() => { globalThis.fetch = initialFetch; });
  register();
  const { app } = await import("../src/server.ts");
  const server = app.listen(0,"127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server,"listening");
  const lookup = (query, time = fresh) => initialFetch(
    "http://127.0.0.1:" + server.address().port + "/owner/customers/lookup", {
      method:"POST", headers:{Authorization:"Bearer " + token(time),"Content-Type":"application/json"},
      body:JSON.stringify(query),
    });
  role = "admin";
  assert.equal((await lookup({email:"customer@example.test"})).status,403);
  role = "owner";
  assert.equal((await lookup({email:"customer@example.test"}, fresh - 901)).status,401);
  assert.equal((await lookup({email:"customer@example.test",customer_id:customer})).status,400);
  assert.equal(requests.length,0);
  const found = await lookup({email:" Customer@Example.Test "});
  assert.equal(found.status,200);
  assert.equal(found.headers.get("cache-control"),"no-store");
  assert.deepEqual(await found.json(),{customer_id:customer});
  assert.deepEqual(requests[0],{p_actor:actor,p_session:session,p_customer:null,p_email:"customer@example.test"});
  value = null;
  assert.equal((await lookup({customer_id:customer})).status,404);
  assert.deepEqual(requests[1],{p_actor:actor,p_session:session,p_customer:customer,p_email:null});
  value = actor;
  assert.equal((await lookup({customer_id:customer})).status,503);
  value = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  assert.equal((await lookup({customer_id:customer})).status,503);
  unavailable = true;
  assert.deepEqual(await (await lookup({customer_id:customer})).json(),{error:"customer_lookup_unavailable"});
});
