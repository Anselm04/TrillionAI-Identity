import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

const uid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const unrelated = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const session = "11111111-1111-4111-8111-111111111111";
function sessionBearer(aal, amr, sessionId = session) {
  return "header." + Buffer.from(JSON.stringify({
    sub: uid, session_id: sessionId, aal, amr,
  })).toString("base64url") + ".fixture";
}
const temporaryBearer = sessionBearer("aal1", [], "22222222-2222-4222-8222-222222222222");
const providerUser = { id: uid, email: "identity@example.test", email_confirmed_at: "2026-01-01T00:00:00Z" };

test("account HTTP routes enforce session scope, security headers and password proof", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "https://app.invalid",
    SUPABASE_URL: "https://supabase.invalid",
    SUPABASE_PUBLISHABLE_KEY: "offline-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "offline-service-role-key",
    IDENTITY_RATE_MODE: "local",
    IDENTITY_ALLOW_PHONE_ONLY: "true",
    IDENTITY_OWNER_EMAIL_RECOVERY: "true",
    IDENTITY_POLICY_RECEIPTS: "false",
  });

  const loopbackFetch = globalThis.fetch;
  const calls = [];
  let user = providerUser;
  let bearer = sessionBearer("aal1", []);
  let customerLogoutResult = false;
  let recoveryAuthorization;
  let recoveryUnavailable = false;
  let role;
  let active = true;
  let localLogoutAllowed = true;
  let otherLogoutStatus = 204;
  let passwordProofStatus = 0;
  let passwordUpdatePolicy = null;
  let returnedPasswordUser = uid;
  let globalLogoutAllowed = true;
  let sessionConfirmation = false;
  let auditState = "available";
  let policyExportAvailable = true;
  let historicalPolicyReceipt = null;
  let auditAborted = false;
  let historyReply = [];
  let historyStatus = 200;
  let historyStalled = false;
  let historyAborted = false;
  let profileRows = [{display_name:"Existing name"}];
  let profileReadStalled = false;
  let profileReadAborted = false;
  let syntheticMembershipPages = null;
  let observedExportPageSignals = null;
  let discoveryPage = null;
  let discoveryMetadata = null;
  let discoverySignals = null;
  let detailReply = null;
  let tenantListReply = null;
  const reviewCaseId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const reviewCreated="2026-12-05T00:00:00Z";
  const queueRow={case_id:reviewCaseId,user_id:unrelated,case_version:1,requested_role:"customer",created_at:reviewCreated};
  let recoveryQueueReply=[queueRow];
  let stallRecoveryQueue=false;
  let abortedRecoveryQueue=false;
  const assessmentSignals=[];

  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://supabase.invalid");
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
    const authorization = new Headers(options?.headers).get("authorization");
    calls.push({ path: url.pathname + url.search, method: options?.method, body, authorization });
    switch (url.pathname) {
      case "/auth/v1/user":
        assert.equal(authorization, "Bearer " + bearer);
        if (options.method === "PUT") {
          assert.deepEqual(body, { password: "replacement password", current_password: "current valid password" });
          assert.ok(options.signal, "provider password mutation must be bounded");
          assert.equal(options.redirect, "error", "passwords must never be sent to a redirect");
          if (passwordUpdatePolicy !== null) {
            return Response.json({ error_code: passwordUpdatePolicy, message: "private diagnostic" }, { status: 400 });
          }
          return Response.json({ id: returnedPasswordUser });
        }
        return Response.json(user);
      case "/rest/v1/rpc/identity_session_active":
        assert.deepEqual(body, { p_user: uid, p_session: session });
        return Response.json(active);
      case "/rest/v1/rpc/identity_confirm_no_sessions":
        assert.equal(authorization, "Bearer offline-service-role-key");
        assert.deepEqual(body, { p_user: uid });
        assert.ok(options.signal, "confirmation read must be bounded");
        return sessionConfirmation === null
          ? Response.json({ message: "private provider detail" }, { status: 503 })
          : Response.json(sessionConfirmation);
      case "/rest/v1/identity_global_roles":
        if (url.searchParams.get("select")==="user_id,role") {
          assessmentSignals.push(options.signal);
          return Response.json([]);
        }
        assert.equal(url.searchParams.get("user_id"), "eq." + uid);
        return Response.json(role ? [{ role }] : []);
      case "/rest/v1/identity_mfa_recovery_cases":
        assert.ok(options.signal instanceof AbortSignal);
        if (url.searchParams.get("case_id")) {
          assessmentSignals.push(options.signal);
          return Response.json([{user_id:unrelated,requested_role:"customer",status:"pending"}]);
        }
        if (stallRecoveryQueue) return await new Promise((_,reject)=>options.signal.addEventListener("abort",()=>{
          abortedRecoveryQueue=true;reject(options.signal.reason);
        },{once:true}));
        return Response.json(recoveryQueueReply);
      case "/rest/v1/identity_mfa_recovery_case_reviews":
        assessmentSignals.push(options.signal);
        return Response.json([]);
      case "/rest/v1/rpc/identity_owner_revoke_customer_sessions":
        assert.deepEqual(body, { p_actor: uid, p_session: session, p_subject: unrelated });
        return Response.json(customerLogoutResult);
      case "/rest/v1/rpc/identity_authorize_customer_password_recovery":
        assert.ok(options.signal instanceof AbortSignal);
        assert.deepEqual(body, { p_actor: uid, p_session: session, p_subject: unrelated });
        return Response.json(recoveryAuthorization ?? null);
      case "/auth/v1/recover":
        assert.equal(options.redirect,"error");
        assert.ok(options.signal instanceof AbortSignal);
        assert.equal(url.searchParams.get("redirect_to"), "https://app.invalid/reset/assisted");
        assert.equal(body.email, "verified@example.test");
        return Response.json({}, { status: recoveryUnavailable ? 503 : 200 });
      case "/rest/v1/identity_profiles":
        assert.ok(options.signal instanceof AbortSignal, "profile storage traffic has a deadline");
        if (options.method === "POST") {
          assert.equal(url.searchParams.get("select"), "display_name");
          return Response.json({ display_name: body.display_name === "Unconfirmed name"
            ? "Different stored name" : body.display_name }, { status: 201 });
        }
        assert.equal(url.searchParams.get("user_id"), "eq." + uid);
        if (profileReadStalled) return new Promise((_,reject) =>
          options.signal.addEventListener("abort",() => {
            profileReadAborted = true;
            reject(options.signal.reason);
          },{once:true}));
        return Response.json(profileRows);
      case "/auth/v1/token":
        assert.equal(url.searchParams.get("grant_type"), "password");
        assert.equal(body.email, user.email);
        assert.equal(body.phone, user.phone);
        assert.equal(options.redirect, "error", "password proof must not follow provider redirects");
        assert.ok(options.signal instanceof AbortSignal, "password proof must have a deadline");
        if (passwordProofStatus) {
          return Response.json({ message: "private provider diagnostic" }, { status: passwordProofStatus });
        }
        if (body.password !== "current valid password") {
          return Response.json({ msg: "Invalid credentials" }, { status: 400 });
        }
        return Response.json({
          access_token: temporaryBearer, refresh_token: "fixture-refresh",
          expires_in: 300, token_type: "bearer", user,
        });
      case "/auth/v1/logout":
        assert.equal(options.redirect, "error");
        assert.ok(options.signal instanceof AbortSignal);
        if (url.searchParams.get("scope") === "others") {
          assert.equal(authorization, "Bearer " + bearer);
          if (otherLogoutStatus === 0) throw new TypeError("synthetic logout transport interruption");
          return new Response(null, { status: otherLogoutStatus });
        }
        if (url.searchParams.get("scope") === "local") {
          assert.equal(authorization, "Bearer " + temporaryBearer);
          return new Response(null, { status: localLogoutAllowed ? 204 : 503 });
        }
        assert.equal(url.searchParams.get("scope"), "global");
        assert.equal(authorization, "Bearer " + bearer);
        return new Response(null, { status: globalLogoutAllowed ? 204 : 503 });
      case "/rest/v1/identity_communication_preferences":
        assert.equal(url.searchParams.get("user_id"), "eq." + uid);
        assert.equal(url.searchParams.get("select"), "optional_email_updates");
        return Response.json([]);
      case "/rest/v1/rpc/identity_list_recorded_password_signins":
        assert.deepEqual(body, {p_user:uid,p_current:session});
        assert.equal(authorization,"Bearer offline-service-role-key");
        assert.ok(options.signal instanceof AbortSignal);
        if (historyStalled) return new Promise((_,reject) =>
          options.signal.addEventListener("abort",() => {
            historyAborted = true;
            reject(options.signal.reason);
          }, {once:true}));
        return historyStatus === 204 ? new Response(null, {status: 204})
          : Response.json(historyReply, {status: historyStatus});
      case "/rest/v1/rpc/identity_export_policy_receipt_page":
        if (observedExportPageSignals) observedExportPageSignals.push(options.signal);
        assert.equal(body.p_user, uid);
        assert.equal(body.p_session, session);
        assert.ok(options.signal);
        assert.equal(body.p_limit, 200);
        if (!policyExportAvailable) return Response.json({ message: "private database detail" }, {status: 503});
        return Response.json(historicalPolicyReceipt && body.p_kind === "terms" && body.p_after === null
          ? [historicalPolicyReceipt] : []);
      case "/rest/v1/identity_memberships":
        assert.equal(url.searchParams.get("user_id"), "eq." + uid);
        if (discoverySignals) {
          assert.equal(url.searchParams.get("status"),"eq.active");
          discoverySignals.push(options.signal);
          return Response.json(url.searchParams.has("organisation_id") ? [] : discoveryPage);
        }
        if (syntheticMembershipPages) {
          observedExportPageSignals.push(options.signal);
          return Response.json(syntheticMembershipPages.shift());
        }
        return Response.json([]);
      case "/rest/v1/rpc/identity_private_organisation_page":
        assert.ok(body.p_kind==="members" || body.p_kind==="invitations");
        assert.deepEqual(body,{p_actor:uid,p_current:session,p_org:unrelated,p_after:null,p_kind:body.p_kind});
        assert.ok(options.signal instanceof AbortSignal);
        return Response.json(tenantListReply);
      case "/rest/v1/rpc/identity_organisation_detail":
        assert.deepEqual(body,{p_actor:uid,p_current:session,p_organisation:unrelated});
        assert.equal(authorization,"Bearer offline-service-role-key");
        assert.ok(options.signal instanceof AbortSignal);
        return Response.json(detailReply);
      case "/rest/v1/identity_organisations":
        assert.ok(discoverySignals);
        assert.equal(url.searchParams.get("select"),"id,name");
        assert.equal(url.searchParams.get("id"),"in.("+unrelated+")");
        discoverySignals.push(options.signal);
        return Response.json(discoveryMetadata);
      case "/rest/v1/identity_audit_log":
        assert.equal(body.user_id, uid);
        assert.ok(["password_changed", "login", "data_exported", "logout"].includes(body.action));
        if (auditState === "unavailable") {
          return Response.json({ message: "private provider diagnostic" }, { status: 503 });
        }
        if (auditState === "stalled") {
          assert.ok(options.signal, "the outgoing audit write needs a deadline");
          return new Promise((resolve, reject) =>
            options.signal.addEventListener("abort", () => {
              auditAborted = true;
              reject(options.signal.reason);
            }, { once: true }));
        }
        return new Response(null, { status: 201 });
      default:
        assert.fail("Unexpected fixture endpoint: " + url.pathname);
    }
  };
  t.after(() => { globalThis.fetch = loopbackFetch; });
  register();
  const { app } = await import("../src/server.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");

  function request(path, { method = "GET", token = bearer, body, listener = server } = {}) {
    const headers = new Headers();
    if (token) headers.set("authorization", "Bearer " + token);
    if (body) headers.set("content-type", "application/json");
    return loopbackFetch("http://127.0.0.1:" + listener.address().port + path, {
      method, headers, body: body && JSON.stringify(body),
    });
  }

  const missing = await request("/account/profile", { token: null });
  assert.equal(missing.status, 401);
  assert.equal(missing.headers.get("cache-control"), "no-store");
  assert.equal(missing.headers.get("x-content-type-options"), "nosniff");
  assert.match(missing.headers.get("content-security-policy"), /default-src 'self'/);
  assert.ok(missing.headers.get("strict-transport-security"));
  assert.equal(calls.length, 0);
  assert.equal((await request("/account/policy-receipts")).status, 404);
  assert.equal((await request("/account/policy-receipts", { method: "POST", body: {} })).status, 404);
  assert.equal(calls.length, 0, "disabled receipts never contact the provider");

  active = false;
  const revoked = await request("/account/profile");
  assert.equal(revoked.status, 401);
  assert.deepEqual(await revoked.json(), { error: "session_revoked" });
  assert.equal(calls.some(call => call.path.includes("identity_profiles")), false);

  active = true;
  const profile = await request("/account/profile");
  assert.deepEqual(await profile.json(), { display_name: "Existing name" });
  await t.test("unknown profile fields are rejected before storage", async subtest => {
    // Keep the shared scenario's real rate-limit budget unchanged.
    const { app: profileApp } = await import("../src/server.ts?profile-write-boundary");
    const profileServer = profileApp.listen(0, "127.0.0.1");
    subtest.after(() => new Promise(resolve => profileServer.close(resolve)));
    await once(profileServer, "listening");
    const since = calls.length;
    const rejected = await request("/account/profile", {
      method: "PATCH", body: { display_name: "  New name  ", user_id: unrelated }, listener: profileServer,
    });
    assert.equal(rejected.status, 400);
    assert.equal(calls.slice(since).some(call => call.path.startsWith("/rest/v1/identity_profiles") && call.method === "POST"), false);
    const unconfirmed = await request("/account/profile", {
      method: "PATCH", body: { display_name: "Unconfirmed name" }, listener: profileServer,
    });
    assert.equal(unconfirmed.status, 503);
    assert.deepEqual(await unconfirmed.json(), { error: "profile_save_not_confirmed" });
  });
  const saved = await request("/account/profile", {
    method: "PATCH", body: { display_name: "  New name  " },
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { message: "Profile saved", display_name: "New name" });
  assert.deepEqual(calls.find(call => call.path.startsWith("/rest/v1/identity_profiles") && call.method === "POST" &&
    call.body.display_name === "New name")?.body, { user_id: uid, display_name: "New name" });

  await t.test("unavailable profile reads do not masquerade as a blank profile", async subtest => {
    subtest.after(() => { profileRows = [{display_name:"Existing name"}]; profileReadStalled = false; });
    profileReadStalled = true;
    const timedOut = await request("/account/profile");
    assert.equal(timedOut.status,503);
    assert.equal(timedOut.headers.get("cache-control"),"no-store");
    assert.deepEqual(await timedOut.json(),{error:"profile_unavailable"});
    assert.equal(profileReadAborted,true);
    profileReadStalled = false;
    profileRows = [{display_name:null}];
    const malformed = await request("/account/profile");
    assert.equal(malformed.status,503);
    assert.deepEqual(await malformed.json(),{error:"profile_unavailable"});
    const since = calls.length;
    const exportFailure = await request("/account/export");
    assert.equal(exportFailure.status,503);
    assert.equal(exportFailure.headers.get("content-disposition"),null);
    assert.deepEqual(await exportFailure.json(),{error:"profile_export_unavailable"});
    assert.equal(calls.slice(since).some(call=>call.path==="/rest/v1/identity_audit_log"),false);
    profileRows = [];
    const noRow = await request("/account/profile");
    assert.equal(noRow.status,200);
    assert.deepEqual(await noRow.json(),{display_name:""});
  });

  await t.test("recorded sign-in history bounds a failed read without treating it as empty", async subtest => {
    const {app:historyApp} = await import("../src/server.ts?history-read-boundary");
    const historyServer = historyApp.listen(0,"127.0.0.1");
    subtest.after(() => new Promise(resolve=>historyServer.close(resolve)));
    await once(historyServer,"listening");
    const read = () => request("/account/recorded-password-sign-ins",{listener:historyServer});
    historyStalled = true;
    try {
      const timedOut = await read();
      assert.equal(timedOut.status,503);
      assert.equal(timedOut.headers.get("cache-control"),"no-store");
      assert.deepEqual(await timedOut.json(),{error:"recorded_sign_ins_unavailable"});
      assert.equal(historyAborted,true);
    } finally { historyStalled = false; }
    for (const [status, data] of [
      [206, [{signed_in_at:"2026-12-05T12:00:00Z"}]], [202, []], [204, null],
    ]) {
      historyStatus = status;
      historyReply = data;
      const incomplete = await read();
      assert.equal(incomplete.status,503);
      assert.equal(incomplete.headers.get("cache-control"),"no-store");
      assert.deepEqual(await incomplete.json(),{error:"recorded_sign_ins_unavailable"});
    }
    historyStatus = 200;
    historyReply = [];
    const validEmpty = await read();
    assert.equal(validEmpty.status,200);
    assert.deepEqual(await validEmpty.json(),{source:"identity_api_password",days:30,entries:[]});
    historyReply = null;
    const revoked = await read();
    assert.equal(revoked.status,401);
    assert.deepEqual(await revoked.json(),{error:"session_revoked"});
    historyReply = [];
  });

  await t.test("entitlements require an authoritative complete caller-scoped billing result", async subtest => {
    const { hooks } = await import("../src/hooks.ts");
    const { createStripeBilling } = await import("../src/stripe-billing.ts");
    subtest.after(() => { delete hooks.listSubscriptions; });
    const read = () => request("/account/entitlements");
    const notConfigured = await read();
    assert.equal(notConfigured.status, 503);
    assert.deepEqual(await notConfigured.json(), {error:"billing_not_connected"});
    const future = new Date(Date.now()+60_000).toISOString();
    const past = new Date(Date.now()-60_000).toISOString();
    hooks.listSubscriptions = async caller => {
      assert.equal(caller, uid);
      return [
        {id:"fixture-active",plan:"Active",status:"active",accessUntil:future},
        {id:"fixture-grace",plan:"Grace",status:"cancelled",accessUntil:future},
        {id:"fixture-expired",plan:"Expired",status:"active",accessUntil:past},
        {id:"fixture-due",plan:"Due",status:"past_due",accessUntil:future},
        {id:"fixture-invalid",plan:"Invalid",status:"active",accessUntil:"not-a-date"},
        {id:"fixture-no-cutoff",plan:"No cutoff",status:"cancelled",accessUntil:null},
      ];
    };
    const valid = await read();
    assert.equal(valid.status, 200);
    assert.deepEqual(await valid.json(), {active:true,grants:[
      {subscriptionId:"fixture-active",plan:"Active",accessUntil:future},
      {subscriptionId:"fixture-grace",plan:"Grace",accessUntil:future},
    ]});

    const stripeRow = {
      id:"sub_fixture1",customer:"cus_fixture1",status:"active",
      cancel_at_period_end:false,current_period_end:Math.floor(Date.now()/1000)+60,
      items:{data:[],has_more:false},
    };
    let pages = 0;
    hooks.listSubscriptions = createStripeBilling("fixture-only",async caller => {
      assert.equal(caller,uid);
      return stripeRow.customer;
    }, async (_url,options) => {
      assert.equal(options.method,"GET");
      pages++;
      return Response.json({data:[stripeRow],has_more:pages===1});
    }).listSubscriptions;
    const refused = await read();
    assert.equal(refused.status, 500);
    assert.deepEqual(await refused.json(), {error:"internal_error"});
    assert.equal(pages,2);
  });

  await t.test("logout only reports the provider's exact confirmation and never follows redirects", async subtest=>{
    subtest.after(()=>{otherLogoutStatus=204;});
    const logout=()=>request("/auth/logout",{method:"POST",body:{scope:"others"}});
    const since=calls.length;
    for(const notConfirmed of [302,200,0]){
      otherLogoutStatus=notConfirmed;
      const unavailable=await logout();
      assert.equal(unavailable.status,502);
      assert.deepEqual(await unavailable.json(),{error:"logout_not_confirmed"});
    }
    assert.equal(calls.slice(since).filter(item=>item.path==="/rest/v1/identity_audit_log").length,0);
    otherLogoutStatus=204;
    const confirmed=await logout();
    assert.equal(confirmed.status,200);
    assert.deepEqual(await confirmed.json(),{message:"Other sessions signed out",scope:"others"});
    const audit=calls.slice(since).filter(item=>item.path==="/rest/v1/identity_audit_log");
    assert.equal(audit.length,1);
    assert.equal(audit[0].body.action,"logout");
  });

  const update = (current_password, listener = server, captchaToken) => request("/auth/change-password", {
    method: "POST", listener, body: { current_password, new_password: "replacement password", captchaToken },
  });
  const denied = await update("incorrect password");
  assert.equal(denied.status, 401);
  assert.deepEqual(await denied.json(), { error: "current_password_invalid" });
  localLogoutAllowed = false;
  const cleanupFailed = await update("current valid password");
  assert.equal(cleanupFailed.status, 502);
  assert.deepEqual(await cleanupFailed.json(), { error: "reauthentication_cleanup_failed" });
  const wrotePassword = call => call.path === "/auth/v1/user" && call.method === "PUT";
  assert.equal(calls.some(wrotePassword), false);

  localLogoutAllowed = true;
  globalLogoutAllowed = false;
  const start = calls.length;
  const unconfirmed = await update("current valid password", server, "password-proof-captcha");
  assert.equal(unconfirmed.status, 502);
  assert.deepEqual(await unconfirmed.json(), { error: "password_changed_session_revoke_unconfirmed" });
  assert.deepEqual(calls.slice(start).map(call => call.path.split("?")[0]).slice(-6), [
    "/auth/v1/token", "/auth/v1/logout", "/auth/v1/user", "/auth/v1/logout",
    "/rest/v1/rpc/identity_confirm_no_sessions", "/rest/v1/identity_audit_log",
  ]);
  const passwordProof = calls.slice(start).find(call => call.path.startsWith("/auth/v1/token"));
  assert.equal(passwordProof?.body.gotrue_meta_security.captcha_token, "password-proof-captcha");
  assert.deepEqual(calls.find(wrotePassword)?.body,
    { password: "replacement password", current_password: "current valid password" });

  await t.test("provider policy and uncertain mutation do not fall back or claim success", async subtest => {
    // Keep the original account scenario's real rate-limit budget intact.
    const { app: boundaryApp } = await import("../src/server.ts?password-change-boundaries");
    const boundaryServer = boundaryApp.listen(0, "127.0.0.1");
    subtest.after(() => new Promise(resolve => boundaryServer.close(resolve)));
    subtest.after(() => { passwordUpdatePolicy = null; returnedPasswordUser = uid; });
    await once(boundaryServer, "listening");

    for (const [status,error] of [[503,"password_proof_unavailable"],[429,"too_many_requests"]]) {
      const since = calls.length;
      passwordProofStatus = status;
      const response = await update("current valid password", boundaryServer).finally(() => { passwordProofStatus = 0; });
      assert.equal(response.status, status);
      assert.deepEqual(await response.json(), { error });
      assert.equal(calls.slice(since).filter(call => call.path.startsWith("/auth/v1/token")).length, 1);
      assert.equal(calls.slice(since).some(call => call.path.startsWith("/auth/v1/logout") ||
        call.method === "PUT" || call.path === "/rest/v1/identity_audit_log"), false);
    }

    passwordUpdatePolicy = "reauthentication_needed";
    const policyStart = calls.length;
    const providerNeedsProof = await update("current valid password", boundaryServer);
    assert.equal(providerNeedsProof.status, 409);
    assert.deepEqual(await providerNeedsProof.json(), { error: "password_reauthentication_required" });
    assert.equal(calls.slice(policyStart).at(-1)?.method, "PUT");
    assert.equal(calls.slice(policyStart).some(call => call.path.startsWith("/auth/v1/admin/")), false);

    passwordUpdatePolicy = null;
    returnedPasswordUser = unrelated;
    const wrongResult = await update("current valid password", boundaryServer);
    assert.equal(wrongResult.status, 502);
    assert.deepEqual(await wrongResult.json(), { error: "password_update_unconfirmed" });
  });

  sessionConfirmation = null;
  const unavailable = await update("current valid password");
  assert.equal(unavailable.status, 502);
  assert.deepEqual(await unavailable.json(), { error: "password_changed_session_revoke_unconfirmed" });

  sessionConfirmation = true;
  const confirmed = await update("current valid password");
  assert.equal(confirmed.status, 200);
  assert.deepEqual(await confirmed.json(), { updated: true, signedOut: true });
  sessionConfirmation = false;
  globalLogoutAllowed = true;
  const success = await update("current valid password");
  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), { updated: true, signedOut: true });

  await t.test("historical receipts remain downloadable when new receipts are disabled", async subtest => {
    historicalPolicyReceipt = {
      kind: "terms", version: "older-v1", document_sha256: "a".repeat(64),
      recorded_at: "2026-01-01T00:00:00+00:00",
    };
    subtest.after(() => { historicalPolicyReceipt = null; });
    const since = calls.length;
    const response = await request("/account/export");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual((await response.json()).policy_receipts, [historicalPolicyReceipt]);
    assert.deepEqual(calls.slice(since).filter(item => item.path.endsWith("/identity_export_policy_receipt_page"))
      .map(item => [item.body.p_kind, item.body.p_after]), [["terms", null], ["terms", "older-v1"], ["privacy_notice", null]]);
  });

  await t.test("tenant list API refuses out-of-contract private provider fields", async subtest => {
    subtest.after(()=>{tenantListReply=null;});
    const path = "/v1/organisations/"+unrelated;
    tenantListReply={members:[],next_cursor:null};
    const empty=await request(path+"/members");
    assert.equal(empty.status,200);
    assert.deepEqual(await empty.json(),tenantListReply);
    tenantListReply={denied:true};
    const denied=await request(path+"/invitations");
    assert.equal(denied.status,404);
    assert.deepEqual(await denied.json(),{error:"not_found"});
    const stamp="2026-01-01T00:00:00Z";
    tenantListReply={invitations:[{id:uid,recipient_email:"synthetic@identity.invalid",role:"staff",
      created_at:stamp,expires_at:stamp,accepted_at:null,revoked_at:null,token_digest:"fixture-private"}],next_cursor:null};
    const rejected=await request(path+"/invitations");
    assert.equal(rejected.status,503);
    assert.deepEqual(await rejected.json(),{error:"invitations_unavailable"});
  });

  await t.test("organisation detail uses one caller/session/tenant-bound projection", async subtest => {
    subtest.after(() => { detailReply=null; });
    const read = () => request("/v1/organisations/"+unrelated.toUpperCase());
    detailReply = {organisation:{id:unrelated,name:"Exact fixture organisation"},role:"staff"};
    const allowed = await read();
    assert.equal(allowed.status,200);
    assert.deepEqual(await allowed.json(),detailReply);
    detailReply = null;
    const denied = await read();
    assert.equal(denied.status,404);
    assert.deepEqual(await denied.json(),{error:"not_found"});
    detailReply = {organisation:{id:uid,name:"Wrong fixture organisation"},role:"owner"};
    const mismatched = await read();
    assert.equal(mismatched.status,503);
    assert.deepEqual(await mismatched.json(),{error:"organisation_unavailable"});
  });

  await t.test("organisation discovery checks an exact active membership metadata batch", async subtest => {
    discoveryPage = [{organisation_id:unrelated,role:"staff",status:"active"}];
    discoverySignals = [];
    subtest.after(()=>{discoverySignals=null; discoveryPage=null; discoveryMetadata=null;});
    discoveryMetadata = [{id:unrelated,name:"Fixture organisation"}];
    const healthy = await request("/v1/organisations");
    assert.equal(healthy.status,200);
    assert.deepEqual(await healthy.json(),{organisations:[{id:unrelated,name:"Fixture organisation",role:"staff"}]});
    assert.equal(discoverySignals.length,3);
    assert.ok(discoverySignals[0] instanceof AbortSignal);
    assert.ok(discoverySignals.every(signal=>signal===discoverySignals[0]));
    const unicodeName = "🌱".repeat(120);
    discoveryMetadata = [{id:unrelated,name:unicodeName}];
    const unicodeListing = await request("/v1/organisations");
    assert.equal(unicodeListing.status,200);
    assert.equal((await unicodeListing.json()).organisations[0].name,unicodeName);
    for(const invalid of [[], [{id:uid,name:"Unexpected organisation"}],
      [{id:unrelated,name:"Fixture organisation"},{id:unrelated,name:"Repeated organisation"}]]) {
      discoveryMetadata = invalid;
      const unavailable = await request("/v1/organisations");
      assert.equal(unavailable.status,503);
      assert.deepEqual(await unavailable.json(),{error:"organisations_unavailable"});
    }
    discoveryPage = [];
    discoverySignals.length=0;
    const eligibleEmpty = await request("/v1/organisations");
    assert.equal(eligibleEmpty.status,200);
    assert.deepEqual(await eligibleEmpty.json(),{organisations:[]});
    assert.equal(discoverySignals.length,1);
  });

  await t.test("all account export pages share a deadline and a malformed later page withholds the file", async subtest => {
    const row = {organisation_id:unrelated,role:"staff",status:"active",created_at:"2026-01-01T00:00:00Z"};
    syntheticMembershipPages = [[row],[{...row,role:"unknown"}]];
    observedExportPageSignals = [];
    subtest.after(() => { syntheticMembershipPages = null; observedExportPageSignals = null; });
    const since = calls.length;
    const response = await request("/account/export");
    assert.equal(response.status,503);
    assert.equal(response.headers.get("content-disposition"),null);
    assert.deepEqual(await response.json(), {error:"membership_export_unavailable"});
    assert.equal(observedExportPageSignals.length,4);
    assert.ok(observedExportPageSignals[0] instanceof AbortSignal);
    assert.ok(observedExportPageSignals.every(signal=>signal===observedExportPageSignals[0]));
    assert.equal(calls.slice(since).some(item=>item.path==="/rest/v1/identity_audit_log"),false);
  });

  await t.test("failed configured host export withholds the file and success audit", async subtest => {
    const {hooks} = await import("../src/hooks.ts");
    subtest.after(()=>{delete hooks.exportUserData;});
    hooks.exportUserData = async (caller,signal) => {
      assert.equal(caller,uid);
      assert.ok(signal instanceof AbortSignal);
      throw Error("private adapter diagnostic");
    };
    const since = calls.length;
    const failed = await request("/account/export");
    assert.equal(failed.status,503);
    assert.equal(failed.headers.get("content-disposition"),null);
    assert.deepEqual(await failed.json(), {error:"additional_export_unavailable"});
    assert.equal(calls.slice(since).some(item=>item.path==="/rest/v1/identity_audit_log"),false);
  });

  await t.test("receipt storage failure cannot return a partial account export", async subtest => {
    policyExportAvailable = false;
    subtest.after(() => { policyExportAvailable = true; });
    const since = calls.length;
    const response = await request("/account/export");
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("content-disposition"), null);
    assert.deepEqual(await response.json(), { error: "policy_receipt_export_unavailable" });
    assert.equal(calls.slice(since).some(item => item.path === "/rest/v1/identity_audit_log"), false);
  });

  await t.test("required audit outage withholds login credentials and personal data", async subtest => {
    auditState = "unavailable";
    subtest.after(() => { auditState = "available"; });
    const since = calls.length;
    const responses = [
      await request("/auth/login", {
        method: "POST", token: null, body: { email: user.email, password: "current valid password" },
      }),
      await request("/account/export"),
    ];
    for (const response of responses) {
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("content-disposition"), null);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.deepEqual(await response.json(), { error: "audit_unavailable", operationOutcome: "unconfirmed" });
    }
    assert.deepEqual(calls.slice(since).filter(call => call.path === "/rest/v1/identity_audit_log")
      .map(call => call.body.action), ["login", "data_exported"]);
  });

  await t.test("stalled audit dependency fails closed after the provider password changed", { timeout: 9_000 }, async subtest => {
    auditState = "stalled";
    subtest.after(() => { auditState = "available"; });
    const since = calls.length;
    const response = await update("current valid password");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "audit_unavailable", operationOutcome: "unconfirmed" });
    assert.equal(auditAborted, true, "the audit deadline actually aborted the write");
    const paths = calls.slice(since).map(call => call.path.split("?")[0]);
    assert.ok(calls.slice(since).some(wrotePassword));
    assert.equal(paths.at(-1), "/rest/v1/identity_audit_log");
    assert.equal(paths.filter(path => path === "/rest/v1/identity_audit_log").length, 1);
    assert.deepEqual(calls.at(-1)?.body, { user_id: uid, action: "password_changed" });
  });

  user = { id: uid, phone: "+15551234567" };
  assert.equal((await request("/account/profile")).status, 403);
  user = { ...user, phone_confirmed_at: "2026-01-01T00:00:00Z" };
  assert.equal((await request("/account/profile")).status, 200);
  assert.equal((await update("current valid password")).status, 200);
  role = "admin";
  assert.equal((await request("/account/profile")).status, 403);
  role = undefined;
  assert.equal((await request("/v1/invitations/accept", { method: "POST", body: { token: "a".repeat(43) } })).status, 403);

  const revokeCustomer = (id = unrelated) =>
    request("/owner/customers/" + id + "/sessions", { method: "DELETE" });
  user = { ...providerUser, factors: [{ factor_type: "totp", status: "verified" }] };
  role = "admin";
  const now = Math.floor(Date.now() / 1000);
  const totpBearer = timestamp => sessionBearer("aal2", [{ method: "totp", timestamp }]);
  bearer = totpBearer(now);
  const revocations = () => calls.filter(call => call.path.endsWith("identity_owner_revoke_customer_sessions"));
  assert.equal((await revokeCustomer()).status, 403);
  role = "owner";
  bearer = sessionBearer("aal2", [{ method: "mfa/recovery_code", timestamp: now }]);
  const recoveryCodeOnly = await request("/owner/ping");
  assert.equal(recoveryCodeOnly.status, 401);
  assert.deepEqual(await recoveryCodeOnly.json(), { error: "reauth_required" });
  assert.equal(revocations().length, 0);
  bearer = totpBearer(now - 901);
  assert.equal((await revokeCustomer()).status, 401);
  bearer = totpBearer(now);
  assert.equal((await revokeCustomer("invalid")).status, 400);
  assert.equal(revocations().length, 0);
  assert.equal((await revokeCustomer()).status, 404);
  customerLogoutResult = true;
  assert.equal((await revokeCustomer()).status, 204);
  assert.equal(revocations().length, 2);

  await t.test("private recovery queue and evidence assessment have bounded provider reads",async()=>{
    const path="/owner/mfa-recovery/requests";
    const ok=await request(path);
    assert.equal(ok.status,200);
    assert.deepEqual(await ok.json(),{cases:[queueRow],nextCursor:null});
    recoveryQueueReply=null;
    const missing=await request(path);
    assert.equal(missing.status,503);
    assert.deepEqual(await missing.json(),{error:"recovery_queue_unavailable"});
    stallRecoveryQueue=true;
    const timed=await request(path);
    assert.equal(timed.status,503);
    assert.deepEqual(await timed.json(),{error:"recovery_queue_unavailable"});
    assert.equal(abortedRecoveryQueue,true);
    stallRecoveryQueue=false;
    const evidence=await request("/admin/mfa-recovery/requests/"+reviewCaseId+"/assessment");
    assert.equal(evidence.status,200);
    assert.deepEqual(await evidence.json(),{status:"awaiting_independent_reviews",
      independentReviewCount:0,unlockAuthorized:false,mfaResetAuthorized:false});
    assert.equal(assessmentSignals.length,3);
    assert.ok(assessmentSignals[0] instanceof AbortSignal);
    assert.ok(assessmentSignals.every(value=>value===assessmentSignals[0]));
  });

  const initiateRecovery = body => request("/owner/customers/" + unrelated + "/password-recovery",
    { method: "POST", body });
  const sends = () => calls.filter(call => call.path.startsWith("/auth/v1/recover"));
  assert.equal((await initiateRecovery({ email: "override@example.test" })).status, 400);
  assert.equal((await initiateRecovery()).status, 404);
  assert.equal(sends().length, 0);
  recoveryAuthorization = "verified@example.test";
  recoveryUnavailable = true;
  assert.equal((await initiateRecovery()).status, 503);
  recoveryUnavailable = false;
  const initiated = await initiateRecovery({ captchaToken: "customer-recovery-captcha" });
  assert.equal(initiated.status, 202);
  assert.doesNotMatch(JSON.stringify(await initiated.json()), /verified@example|token|reset\?/);
  assert.equal(sends().length, 2);
  assert.equal(sends().at(-1).body.gotrue_meta_security.captcha_token, "customer-recovery-captcha");

});
