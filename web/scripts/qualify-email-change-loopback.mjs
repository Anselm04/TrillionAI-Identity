import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { request } from 'node:http';
import { createHmac, createPublicKey, randomUUID, verify as verifySignature } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { emailLinkTransport } from "../src/email-link-transport.ts";
import { createIdentityAuth, createPasswordRecovery } from '../src/identity-auth-client.ts';
import { readRecoveryCallback } from '../src/recovery-callback.ts';
import { authorizationId, createConsentClient } from '../src/oauth-consent.ts';
import { beginStoredAuthorization, exchangeStoredCallback } from '../../sdk/typescript/oauth.ts';

// Enrollment, email, and the account itself are unique synthetic fixtures.
// Run only with scripts/qualify-email-change-loopback.sh.

const base = 'https://127.0.0.1:38444';
const callback = base + '/verified';
const get = (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
let readinessUnavailablePath = '';
let deletionAuditUnavailable = false;
let deletionLogoutUnconfirmed = false;
let mountedEmailLinkFixture;
const server = createServer({key:readFileSync(process.env.LOCAL_KEY),cert:readFileSync(process.env.LOCAL_CERT)}, (req,res)=>{
  const url = new URL(req.url, callback);
  if (mountedEmailLinkFixture?.serve(req, res, url)) return;
  if (process.env.LOCAL_API_DELETION === 'true' && deletionLogoutUnconfirmed &&
      req.method === 'POST' && url.pathname === '/auth/v1/logout' && url.searchParams.get('scope') === 'others') {
    res.writeHead(200,{'content-type':'application/json'}).end('{}');
    return;
  }
  if (process.env.LOCAL_API_DELETION === 'true' && deletionAuditUnavailable &&
      req.method === 'POST' && url.pathname === '/rest/v1/identity_audit_log') {
    res.writeHead(503,{'content-type':'application/json'}).end('{"message":"disposable audit unavailable"}');
    return;
  }
  if (process.env.LOCAL_API_READINESS === 'true' && url.pathname===readinessUnavailablePath) {
    res.writeHead(503,{'content-type':'application/json'}).end('{"message":"disposable dependency interruption"}');
    return;
  }
  if (url.pathname === '/verified' || url.pathname === '/reset' || (process.env.LOCAL_MAGIC_LINK === 'true' && url.pathname === '/sign-in/link') || (process.env.LOCAL_API_ASSISTED === 'true' && url.pathname === '/reset/assisted')) {res.writeHead(200,{'cache-control':'no-store'});res.end('local qualification callback');return;}
  const route = url.pathname.startsWith('/auth/v1/') ? ['/auth/v1', 38881] :
    process.env.LOCAL_API_SESSIONS === 'true' && url.pathname.startsWith('/rest/v1/') ? ['/rest/v1', 38023] : null;
  if (!route) {res.writeHead(404);res.end();return;}
  const [prefix, port] = route;
  const upstream = request({hostname:'127.0.0.1',port,path:url.pathname.slice(prefix.length)+url.search,method:req.method,headers:req.headers}, reply=>{
    res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);
  });
  upstream.on('error',()=>{res.writeHead(502);res.end();});
  req.pipe(upstream);
});
await new Promise((resolve,reject)=>server.listen(38444,'127.0.0.1',resolve).once('error',reject));
const assertState = (v,label) => assert.ok(v,label);
const localMail = async (addresses,purpose,target=callback,excludedUrl,excludedIds=new Set()) => {
    const urls = new Map();
    for(let i=0;i<60 && urls.size<addresses.length;i++){
      const listing = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
      for(const msg of listing.messages ?? []) {
        const address = msg.To?.[0]?.Address;
        if(!addresses.includes(address) || urls.has(address) || excludedIds.has(msg.ID)) continue;
        const detail=await (await get(`http://127.0.0.1:38025/api/v1/message/${encodeURIComponent(msg.ID)}`)).json();
        const html = detail.HTML ?? '';
        const found=[...html.matchAll(/href="([^"]+)"/g)]
          .map((m)=>new URL(m[1].replaceAll('&amp;','&')))
          .filter((url)=>url.origin === base && !url.username && !url.password && url.pathname === '/auth/v1/verify' && url.searchParams.get('type') === purpose && url.searchParams.get('redirect_to') === target);
        assertState(found.length === 1,'each synthetic inbox carries one provider verification link to the exact local callback');
        if (purpose === 'magiclink') {
          assertState(html.includes('data-identity-template="email-sign-in-link"'),
            'the link uses the separately selected disposable sign-in template');
        }
        if (process.env.LOCAL_TRACKED_EMAIL_TEMPLATES === 'true') {
          const template = {signup:'signup', recovery:'recovery', email_change:'email_change'}[purpose];
          assertState(template && html.includes(`data-identity-template="${template}"`),
            'provider rendered the tracked link template, not a default fallback');
        }
        if (found[0].href!==excludedUrl) urls.set(address,found[0]);
      }
      if(urls.size<addresses.length) await sleep(200);
    }
    assertState(urls.size === addresses.length,'the expected synthetic inboxes receive provider verification links');
    return urls;
};
const follow = async (url,target=callback) => {
  const reply=await get(url,{redirect:'manual'});
  assertState(reply.status===302 || reply.status===303,'provider returned a redirect');
  const destination=new URL(reply.headers.get('location'));
  assertState(!destination.username && !destination.password && destination.origin + destination.pathname === target,'provider stayed on exact HTTPS callback');
  const landing=await get(destination,{redirect:'error'});
  assertState(landing.ok,'same-origin HTTPS callback served');
  return destination;
};
async function openFixtureIdentityApi() {
    Object.assign(process.env, {
      NODE_ENV: 'test', APP_URL: base, SUPABASE_URL: base,
      SUPABASE_PUBLISHABLE_KEY: 'synthetic-local-publishable-key',
      SUPABASE_SERVICE_ROLE_KEY: process.env.LOCAL_PGRST_SERVICE_KEY || 'synthetic-unused-fixture-admin-key',
      IDENTITY_RATE_MODE: process.env.LOCAL_API_OWNER_WAITLIST === 'true' || process.env.LOCAL_API_DENIAL_SIGNAL === 'true'
        ? 'shared' : 'local',
      IDENTITY_LOGIN_DENIAL_SIGNAL: String(process.env.LOCAL_API_DENIAL_SIGNAL === 'true'),
      IDENTITY_PRIVILEGED_NETWORKS: process.env.LOCAL_API_PRIVILEGED_NETWORKS === 'true' ? '127.0.0.1/32' : '',
      TRUST_PROXY_HOPS: process.env.LOCAL_API_PRIVILEGED_NETWORKS === 'true' ? '1' : '0',
      IDENTITY_RATE_SECRET: randomUUID() + randomUUID(),
      IDENTITY_SIGNUP_WAITLIST: String(process.env.LOCAL_API_OWNER_WAITLIST === 'true'),
      IDENTITY_OWNER_SIGNUP_WAITLIST_REVIEW: String(process.env.LOCAL_API_OWNER_WAITLIST === 'true'),
      IDENTITY_OWNER_SIGNUP_WAITLIST_DECISION: String(process.env.LOCAL_API_OWNER_WAITLIST === 'true'),
      IDENTITY_OWNER_EMAIL_RECOVERY: String(process.env.LOCAL_API_ASSISTED === 'true'),
      IDENTITY_OWNER_CUSTOMER_SUSPENSION: String(process.env.LOCAL_API_OWNER_SUSPENSION === 'true'),
      IDENTITY_OWNER_CUSTOMER_LOOKUP: String(process.env.LOCAL_API_OWNER_LOOKUP === 'true'),
      IDENTITY_CUSTOMER_SUPPORT_VIEW: String(process.env.LOCAL_API_SUPPORT_VIEW === 'true'),
      IDENTITY_EMAIL_LINK_SIGN_IN: String(process.env.LOCAL_MAGIC_LINK === 'true'),
      IDENTITY_SOCIAL_UNLINK: String(process.env.LOCAL_API_SOCIAL_UNLINK === 'true'),
      IDENTITY_DOMAIN_JOIN_INTAKE: String(process.env.LOCAL_API_DOMAIN_JOIN === 'true'),
      IDENTITY_DATABASE_ACCESS_WINDOWS: String(process.env.LOCAL_API_ACCESS_WINDOWS === 'true'),
      IDENTITY_READINESS_EVENTS: String(process.env.LOCAL_API_READINESS_EVENTS === 'true'),
      IDENTITY_SESSION_INVENTORY_METADATA: String(process.env.LOCAL_API_SESSION_METADATA === 'true'),
      IDENTITY_DOMAIN_JOIN_REVIEW: String(process.env.LOCAL_API_DOMAIN_JOIN === 'true'),
      IDENTITY_POLICY_RECEIPTS: String(process.env.LOCAL_POLICY_RECEIPTS === 'true'),
    });
    const { app } = await import('../../backend/dist/server.js');
    let api;
    await new Promise((resolve, reject) => {
      api = app.listen(0, '127.0.0.1', resolve).once('error', reject);
    });
    return api;
}

async function qualifyGuestAccountBoundary() {
  const api = await openFixtureIdentityApi();
  const apiBase = `http://127.0.0.1:${api.address().port}`;
  const client = () => createClient(base,'synthetic-local-publishable-key',{
    auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
  });
  const me = token => get(apiBase+'/me',{headers:{authorization:'Bearer '+token}});
  try {
    const guest = await client().auth.signInAnonymously();
    const session = guest.data.session;
    assertState(!guest.error && session && guest.data.user?.is_anonymous===true,
      'the pinned disposable provider issues an explicitly anonymous test session');
    const protectedReply = await me(session.access_token);
    const body = await protectedReply.json();
    assertState(protectedReply.status===403 && Object.keys(body).join()==='error'
      && body.error==='verified_account_session_required','the guest cannot access verified account data');
    const refresh = await get(apiBase+'/auth/refresh',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({refresh_token:session.refresh_token}),
    });
    const renewal = await refresh.json();
    assertState(refresh.status===401 && Object.keys(renewal).join()==='error','Identity does not issue guest refresh credentials');

    const flow = createIdentityAuth({supabase:client(),verificationUrl:callback,recoveryUrl:base+'/reset'});
    const email = `permanent-boundary-${randomUUID()}@identity.invalid`;
    const signup = await flow.signUp(email,randomUUID()+'B8!');
    assertState(!signup.error && signup.data.user?.id,'separate synthetic signup succeeds');
    const landing = await follow((await localMail([email],'signup')).get(email));
    const permanent = await flow.exchangeCallbackCode(landing.searchParams.get('code')??'');
    assertState(!permanent.error && permanent.data.session?.user.id===signup.data.user.id,
      'verified test account is not the guest');
    const allowed = await me(permanent.data.session.access_token);
    const account = await allowed.json();
    assertState(allowed.ok && account.id===signup.data.user.id && account.role==='customer',
      'the permanent test account retains its existing scoped access');
    console.log('PASS disposable Auth guest boundary: provider guest refused protected access and renewal; verified customer unchanged');

    // A separate guest exercises the provider's verified conversion,
    // without enabling an anonymous signup or conversion UI in Identity.
    const converting = client();
    const before = await converting.auth.signInAnonymously();
    const beforeSession = before.data.session;
    assertState(!before.error && beforeSession && before.data.user?.is_anonymous===true,
      'a separate disposable provider guest exists for conversion');
    const originalId = beforeSession.user.id;
    const convertedEmail = `verified-guest-${randomUUID()}@identity.invalid`;
    const pending = await converting.auth.updateUser({email:convertedEmail,password:randomUUID()+'G7!'},
      {emailRedirectTo:callback});
    assertState(!pending.error && pending.data.user?.id===originalId && pending.data.user.is_anonymous===true,
      'requesting conversion does not make the guest permanent');
    const stillGuest = await me(beforeSession.access_token);
    assertState(stillGuest.status===403,'pending confirmation cannot authorize account access');
    const conversionLink=(await localMail([convertedEmail],'email_change')).get(convertedEmail);
    const conversion = await follow(conversionLink);
    const code = conversion.searchParams.get('code');
    assertState(typeof code==='string' && code.length>0,'provider completed its PKCE email callback');
    const complete = await converting.auth.exchangeCodeForSession(code);
    const convertedSession = complete.data.session;
    assertState(!complete.error && convertedSession?.user.id===originalId
      && convertedSession.user.email===convertedEmail && convertedSession.user.email_confirmed_at
      && convertedSession.user.is_anonymous===false,'provider confirms the mailbox and converts the same account');
    const verifiedAccount = await me(convertedSession.access_token);
    const details=await verifiedAccount.json();
    assertState(verifiedAccount.ok && details.id===originalId && details.role==='customer',
      'only the verified permanent credential reaches the same scoped account');
    console.log('PASS disposable guest conversion: pending guest refused, verified provider callback yields same-account customer access');
  } finally { await new Promise(resolve=>api.close(resolve)); }
}

async function qualifyPasswordDenialSignal() {
  let api;
  const originalWarning = console.warn;
  const notices = [];
  try {
    const provider = createClient(base,'synthetic-local-publishable-key',{
      auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
    });
    const flow = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
    const email = `denial-signal-${randomUUID()}@identity.invalid`;
    const password = randomUUID()+'A8!';
    const signup = await flow.signUp(email,password);
    assertState(!signup.error && signup.data.user?.id,'synthetic signup succeeds');
    const landing = await follow((await localMail([email],'signup')).get(email));
    const confirmed = await flow.exchangeCallbackCode(landing.searchParams.get('code')??'');
    assertState(!confirmed.error && confirmed.data.session?.user.id===signup.data.user.id,
      'the expected test account is verified');
    console.warn = (...args) => {
      if(typeof args[0]==='string' && args[0].includes('identity.repeated_password_denials')) notices.push(args);
      else originalWarning(...args);
    };
    api = await openFixtureIdentityApi();
    const login = candidate => get(`http://127.0.0.1:${api.address().port}/auth/login`, {
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:candidate}),
    });
    const denied = async () => {
      const response = await login(randomUUID()+'B8!');
      const body = await response.json();
      assertState(response.status===401 && Object.keys(body).join()==='error' && body.error==='invalid_credentials',
        'the signal does not change the synthetic public credential response');
    };
    for(let i=0;i<4;i++) { await denied(); await sleep(75); }
    assertState(notices.length===0,'the provider denial threshold has not been reached');
    await denied();
    for(let i=0;i<40&&notices.length===0;i++)await sleep(25);
    assertState(notices.length===1 && notices[0].length===1 &&
      notices[0][0]===JSON.stringify({event:'identity.repeated_password_denials'}),
      'only a fixed event is emitted by the exact threshold');
    await denied();
    const success = await login(password);
    const result = await success.json();
    const after = await provider.auth.getUser(result.access_token);
    assertState(success.ok && !after.error && after.data.user?.id===signup.data.user.id,
      'the same synthetic account still signs in with verified credentials');
    assertState(notices.length===1,'the signal does not repeat in the same count progression');
    console.log('PASS disposable password-denial signal: fixed threshold event, unchanged denials, no lockout, same verified account signs in');
  } finally {
    console.warn = originalWarning;
    if(api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyRequiredProviderCaptcha() {
  const email = `captcha-required-${randomUUID()}@identity.invalid`;
  const password = randomUUID() + 'T8!';
  for (const [path, fields] of [
    ['/signup', {password}],
    ['/resend', {type:'signup'}],
    ['/recover', {}],
    ['/otp', {create_user:false}],
    ['/token?grant_type=password', {password}],
  ]) {
    const response = await get(base+'/auth/v1'+path,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,...fields}),
    });
    const result = await response.json();
    assertState(response.status===400 && result.error_code==='captcha_failed'
      && !result.access_token && !result.refresh_token,
      'configured disposable Auth refuses the request without a proof: '+path);
  }
  const mailbox = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
  assertState(mailbox.total===0,'no protected request sent any fixture mail');
  console.log('PASS disposable Auth requires CAPTCHA proof before signup, resend, recovery, email code or password login');
}

async function qualifyApiSocialUnlink() {
  const api = await openFixtureIdentityApi();
  const apiUrl = `http://127.0.0.1:${api.address().port}`;
  const publicClient = () => createClient(base, 'synthetic-local-publishable-key', {
    auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
  });
  const headers = token => ({authorization:'Bearer '+token,'content-type':'application/json'});
  const db = async sql => (await promisify(execFile)(process.env.LOCAL_EVIDENCE_PSQL, [
    '-XwAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','38432','-U','postgres','-d','postgres','-c',sql,
  ], {env:{HOME:process.cwd(),PGPASSWORD:readFileSync('pg-password','utf8').trim(),
    PGOPTIONS:'-c statement_timeout=3000',PGCONNECT_TIMEOUT:'3'},timeout:4000,maxBuffer:4096})).stdout.trim();
  let step = 'create and verify disposable accounts';
  try {
    const makeAccount = async () => {
      const provider = publicClient();
      const flow = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `unlink-${randomUUID()}@identity.invalid`;
      const password = randomUUID()+'A8!';
      const signup = await flow.signUp(email,password);
      const uid = signup.data.user?.id;
      assertState(!signup.error && /^[0-9a-f-]{36}$/.test(uid),'synthetic account was provisioned');
      const landing = await follow((await localMail([email],'signup')).get(email));
      const confirmed = await flow.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      assertState(!confirmed.error && confirmed.data.session?.user.id===uid,'synthetic mailbox confirms the same account');
      const identityId = randomUUID();
      // Seed only the post-link state in this disposable database; no contact
      // with a social provider and no bypass in the Identity unlink entry point.
      await db(`insert into auth.identities(id,provider_id,user_id,identity_data,provider,created_at,updated_at)
        select '${identityId}'::uuid, '${identityId}',id,
          jsonb_build_object('sub','${identityId}','email',email,'email_verified',true),
          'google',now(),now() from auth.users where id='${uid}'::uuid`);
      const user = await provider.auth.getUser(confirmed.data.session.access_token);
      const emailIdentity = user.data.user?.identities?.find(x=>x.provider==='email')?.identity_id;
      assertState(!user.error && emailIdentity &&
        user.data.user.identities.some(x=>x.identity_id===identityId),'provider sees both expected identities');
      return {provider,flow,email,password,uid,identityId,emailIdentity,session:confirmed.data.session};
    };
    const subject = await makeAccount(), peer = await makeAccount();
    const remove = (token, identity, password) => get(apiUrl+'/account/connected-identities/'+identity,{
      method:'DELETE',headers:headers(token),body:JSON.stringify({current_password:password}),
    });
    const check = async (response,status,code) => {
      assertState(response.status===status && (await response.json()).error===code,
        'safe-unlink denied the synthetic request at the expected boundary: '+code);
    };
    step = 'verify provider MFA and exact identity selection';
    const factor = await subject.flow.mfa.enrollTotp('Disposable unlink authenticator');
    assertState(!factor.error && factor.data?.type==='totp','test authenticator is enrolled');
    const verified = await subject.flow.mfa.verifyTotp(factor.data.id,
      fixtureAuthenticatorCode(factor.data.totp.secret,Math.floor(Date.now()/30_000)));
    assertState(!verified.error,'provider accepts the subject’s authenticator');
    const session = (await subject.flow.getSession()).data.session;
    const token = session.access_token;
    const withoutMfa = await remove(subject.session.access_token,subject.identityId,subject.password);
    assertState(withoutMfa.status===401 || withoutMfa.status===403,'password-only session cannot unlink');
    await check(await remove(token,subject.emailIdentity,subject.password),409,'identity_unlink_unavailable');
    await check(await remove(token,peer.identityId,subject.password),409,'identity_unlink_unavailable');
    await check(await remove(token,subject.identityId,randomUUID()),401,'current_password_invalid');
    const pre = await subject.provider.auth.getUser(token);
    assertState(pre.data.user?.identities?.some(x=>x.identity_id===subject.identityId),'all denials leave the target identity attached');
    step = 'remove only the selected link and revoke old target sessions';
    const removed = await remove(token,subject.identityId,subject.password);
    assertState(removed.ok,'Identity confirms provider removal and global sign-out (HTTP '+removed.status+')');
    const result = await removed.json();
    assertState(result.unlinked===true && result.signedOut===true,'API confirms both postconditions');
    const old = await get(apiUrl+'/account/sessions',{headers:headers(token)});
    const refresh = await get(apiUrl+'/auth/refresh',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({refresh_token:session.refresh_token})});
    assertState(old.status===401 && refresh.status===401,'previous target access and refresh no longer work');
    const peerUser = await peer.provider.auth.getUser(peer.session.access_token);
    assertState(!peerUser.error && peerUser.data.user?.identities?.some(x=>x.identity_id===peer.identityId),
      'unrelated account and its social link are unchanged');
    step = 'verify the same account can still use its original email and password';
    const fresh = await publicClient().auth.signInWithPassword({email:subject.email,password:subject.password});
    const user = fresh.data.user;
    assertState(!fresh.error && user?.id===subject.uid && user.identities?.some(x=>x.identity_id===subject.emailIdentity)
      && !user.identities.some(x=>x.identity_id===subject.identityId),'same-account fallback survives and removed link stays absent');
    const audit = await db(`select exists(select 1 from auth.audit_log_entries
      where payload->>'action'='identity_unlinked' and payload->'traits'->>'identity_id'='${subject.identityId}')
      and exists(select 1 from public.identity_audit_log where user_id='${subject.uid}'::uuid and action='social_identity_unlinked')`);
    assertState(audit==='t','provider and Identity recorded the successful scoped action');
    console.log('PASS disposable Auth safe unlink: exact social link only, password and MFA gates, old sessions revoked, email fallback and peer unaffected, both audit records present');
  } catch (error) {
    throw new Error('Disposable social unlink failed at '+step+': '+error.message);
  } finally { await new Promise(resolve=>api.close(resolve)); }
}

async function qualifyApiAccountState() {
  let api;
  let step = 'prepare two synthetic accounts';
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const authConfig = {flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false};
    const publicClient = () => createClient(base,'synthetic-local-publishable-key',{auth:authConfig});
    const makeAccount = async () => {
      const flow = createIdentityAuth({supabase:publicClient(),verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `account-state-${randomUUID()}@identity.invalid`;
      const password = randomUUID()+'A8!';
      const signup = await flow.signUp(email,password);
      assertState(!signup.error && signup.data.user?.id,'synthetic signup succeeds');
      const landing = await follow((await localMail([email],'signup')).get(email));
      const confirmed = await flow.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      const session = confirmed.data.session;
      assertState(!confirmed.error && session?.user.id===signup.data.user.id,'requested synthetic account confirmed');
      return {email,password,session,id:session.user.id};
    };
    const login = (account,password=account.password) => get(apiUrl+'/auth/login',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:account.email,password}),
    });
    const refresh = token => get(apiUrl+'/auth/refresh',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refresh_token:token}),
    });
    const scope = token => get(apiUrl+'/account/sessions',{headers:{authorization:'Bearer '+token}});
    const denied = async (response,error) => {
      const body = await response.json();
      assertState(response.status===401 && Object.keys(body).join()==='error' && body.error===error,
        'denial is bounded and reveals neither account data nor credentials');
    };
    const subject=await makeAccount();
    const unrelated=await makeAccount();
    assertState((await scope(subject.session.access_token)).ok && (await scope(unrelated.session.access_token)).ok,
      'both verified fixture accounts start active');

    step = 'apply the provider state only to the target fixture account';
    const operator=createClient(base,process.env.LOCAL_PGRST_SERVICE_KEY,{auth:authConfig});
    const setState=duration=>operator.auth.admin.updateUserById(subject.id,{ban_duration:duration});
    const suspended=await setState('1h');
    assertState(!suspended.error && suspended.data.user?.id===subject.id &&
      Date.parse(suspended.data.user.banned_until)>Date.now(),'provider sets expiration on only the selected synthetic account');

    step = 'verify sign-in and active-session boundaries with suspension applied';
    await denied(await login(subject),'invalid_credentials');
    await denied(await login(subject,randomUUID()+'A8!'),'invalid_credentials');
    await denied(await scope(subject.session.access_token),'unauthenticated');
    await denied(await refresh(subject.session.refresh_token),'session_expired');
    assertState((await scope(unrelated.session.access_token)).ok &&
      (await refresh(unrelated.session.refresh_token)).ok,'the unaffected account stays usable');

    step = 'confirm the same account can start a fresh session after release';
    const restored=await setState('none');
    assertState(!restored.error && restored.data.user?.id===subject.id,'provider clears only the selected fixture account state');
    const authenticated=await login(subject);
    assertState(authenticated.ok,'ordinary sign-in can start a new session after the provider clears the restriction');
    const fresh=await authenticated.json();
    assertState(fresh.access_token!==subject.session.access_token && (await scope(fresh.access_token)).ok,'fresh access is usable');
    const resolved=await publicClient().auth.getUser(fresh.access_token);
    assertState(!resolved.error && resolved.data.user?.id===subject.id,'fresh access stays on the same verified account');
    console.log('PASS disposable account state: provider suspension blocks sign-in, prior bearer and renewal; unrelated account and fresh reactivation work');
  } catch (error) {
    console.error(`FAIL Identity account state during ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode=1;
  } finally {
    api?.closeAllConnections();
    if(api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyApiReadiness() {
  let api;
  let step = 'connect to both disposable provider dependencies';
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const status = async (path, code, expected) => {
      const response = await get(apiUrl+path);
      const body=await response.json();
      assertState(response.status===code && response.headers.get('cache-control')==='no-store' &&
        body && Object.keys(body).join() === 'status' && body.status===expected,
        'the API reports only the expected bounded status');
    };
    await status('/ready',200,'ready');
    for (const path of ['/auth/v1/health','/rest/v1/identity_global_roles']) {
      step = path === '/auth/v1/health' ? 'interrupt only the Auth listener' : 'interrupt only the role-store probe';
      readinessUnavailablePath = path;
      await status('/ready',503,'not_ready');
      await status('/health',200,'ok');
      readinessUnavailablePath = '';
      await status('/ready',200,'ready');
    }
    console.log('PASS readiness requires disposable Auth and role store; liveness and recovery remain independent');
    if (process.env.LOCAL_API_READINESS_EVENTS === 'true') {
      const warn = console.warn;
      const events = [];
      console.warn = value => events.push(JSON.parse(value));
      try {
        readinessUnavailablePath='/auth/v1/health';
        await status('/ready',503,'not_ready');
        assert.deepEqual(events,[], 'a single failed probe is not a stable outage signal');
        await status('/ready',503,'not_ready');
        await status('/ready',503,'not_ready');
        readinessUnavailablePath='';
        await status('/ready',200,'ready');
        await status('/ready',200,'ready');
        await status('/health',200,'ok');
        assert.deepEqual(events,[{event:'identity_readiness_unavailable'},{event:'identity_readiness_restored'}],
          'only one fixed event is emitted for each real transition');
        console.log('PASS private readiness events: two probes confirm each transition with no provider or account details');
      } finally {
        console.warn=warn;
        readinessUnavailablePath='';
      }
    }

    step = 'confirm a synthetic customer through the real provider';
    const client = createClient(base,'synthetic-local-publishable-key',{
      auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
    });
    const flow = createIdentityAuth({supabase:client,verificationUrl:callback,recoveryUrl:base+'/reset'});
    const email = `protected-readiness-${randomUUID()}@identity.invalid`;
    const signup = await flow.signUp(email,randomUUID()+'R5!');
    assertState(!signup.error && signup.data.user?.id,'synthetic customer registration succeeds');
    const verified = await follow((await localMail([email],'signup')).get(email));
    const signedIn = await flow.exchangeCallbackCode(verified.searchParams.get('code')??'');
    const session = signedIn.data.session;
    assertState(!signedIn.error && session?.user.id===signup.data.user.id,'same synthetic customer confirmed');
    const me = () => get(apiUrl+'/me',{headers:{authorization:'Bearer '+session.access_token}});
    const accountIsAccessible = async () => {
      const response = await me();
      const body = await response.json();
      assertState(response.ok && body.id===session.user.id && body.role==='customer',
        'the same first-party session has only its expected customer access');
    };
    await accountIsAccessible();
    for (const [path,error] of [
      ['/auth/v1/user','authentication_unavailable'],
      ['/rest/v1/rpc/identity_session_active','session_validation_unavailable'],
      ['/rest/v1/identity_global_roles','authorization_unavailable'],
    ]) {
      step = 'interrupt a dependency while checking protected account access: '+path;
      readinessUnavailablePath = path;
      const response = await me();
      const body = await response.json();
      assertState(response.status===503 && response.headers.get('cache-control')==='no-store'
        && Object.keys(body).join()==='error' && body.error===error,
        'a dependency outage withholds account data and does not claim the session was rejected');
      readinessUnavailablePath = '';
      await accountIsAccessible();
    }
    console.log('PASS disposable protected-route outages: Auth, session and role interruptions remain unavailable, same session recovered each time');
  } catch (error) {
    console.error(`FAIL Identity readiness during ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode=1;
  } finally {
    readinessUnavailablePath = '';
    api?.closeAllConnections();
    if (api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyEmailOtp() {
  let step = 'start disposable Identity API';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const makeClient = () => createClient(base, 'synthetic-local-publishable-key', {
      auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
    });
    const registered = makeClient();
    const email = `otp-${randomUUID()}@identity.invalid`;
    const unknown = `absent-${randomUUID()}@identity.invalid`;
    const requestEmail = (endpoint, address) => get(apiUrl + endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: address }),
    });
    const readCode = async (marker, excluded = new Set()) => {
      for (let i = 0; i < 30; i++) {
        const inbox = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
        assertState(!inbox.messages.some(msg => msg.To?.some(to => to.Address === unknown)), 'unknown account receives no mail');
        for (const msg of inbox.messages.filter(row => !excluded.has(row.ID) && row.To?.some(to => to.Address === email))) {
          const detail = await (await get(`http://127.0.0.1:38025/api/v1/message/${encodeURIComponent(msg.ID)}`)).json();
          const html = detail.HTML ?? '';
          const code = marker.exec(html)?.[1];
          if (code) return { code, html, id: msg.ID };
        }
        await sleep(200);
      }
      assert.fail('Expected numeric email did not arrive');
    };
    const signupMarker = /<p data-identity-template="signup-otp">Or enter this code: <strong>([0-9]{6,10})<\/strong><\/p>/;
    const loginMarker = /<p data-identity-template="email-otp"><strong>([0-9]{6,10})<\/strong><\/p>/;
    const verify = (client, token) => client.auth.verifyOtp({ email, token, type: 'email' });
    step = 'request numeric registration through the actual Identity API';
    const registration = await requestEmail('/auth/passwordless/register', email);
    assertState(registration.status === 202, 'passwordless registration receives a neutral response');
    assertState(!(await registered.auth.getSession()).data.session, 'registration request did not issue a session');
    const signup = await readCode(signupMarker);
    step = 'redeem the numeric signup code';
    const confirmed = await verify(registered, signup.code);
    const principal = confirmed.data.user?.id;
    assertState(!confirmed.error && principal && confirmed.data.session && confirmed.data.user.email_confirmed_at,
      'numeric signup confirms the email and issues a session');
    assertState((await verify(makeClient(), signup.code)).error, 'the signup code cannot be replayed');
    step = 'send OTP through the actual Identity API';
    const send = address => requestEmail('/auth/passwordless/email', address);
    const existingReply = await send(email);
    const absentReply = await send(unknown);
    assertState(existingReply.status === 202 && absentReply.status === 202, 'both responses are neutral 202');
    assertState(await existingReply.text() === await absentReply.text(), 'responses do not disclose account presence');
    step = 'capture the numeric OTP only for the existing account';
    const signIn = await readCode(loginMarker);
    assertState(!/<a(?:\s|>)/i.test(signIn.html) && !/https?:\/\//i.test(signIn.html),
      'tracked numeric sign-in messages contain a code and no links');
    step = 'redeem via the same provider SDK contract as the existing UI';
    const signedOut = makeClient();
    assertState(!(await signedOut.auth.getSession()).data.session, 'request alone did not create a session in the browser client');
    const lifecycle = process.env.LOCAL_NUMERIC_OTP_LIFECYCLE === 'true';
    const attempts = lifecycle
      ? await Promise.all([verify(signedOut, signIn.code), verify(makeClient(), signIn.code)])
      : [await verify(signedOut, signIn.code)];
    const sessions = attempts.filter(attempt => !attempt.error && attempt.data.session);
    assertState(sessions.some(attempt => attempt.data.user?.id === principal),
      'numeric sign-in issues a session for the same verified account');
    assertState((await verify(makeClient(), signIn.code)).error, 'the sign-in code cannot be replayed');

    if (lifecycle) {
      step = 'verify resend throttling and principal continuity';
      const repeat = await requestEmail('/auth/passwordless/register', email);
      assertState(repeat.status === 202, 'throttled repeat uses the same registration status');
      const inbox = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
      assertState(inbox.messages.filter(row => row.To?.some(to => to.Address === email)).length === 2,
        'no additional email is issued during the resend interval');
      await sleep(4_100);
      assertState((await requestEmail('/auth/passwordless/register', email)).status === 202,
        'registration is available after the resend interval');
      const repeatCode = await readCode(loginMarker, new Set([signIn.id]));
      const existing = await verify(makeClient(), repeatCode.code);
      assertState(!existing.error && existing.data.session && existing.data.user?.id === principal,
        'registration for a verified email retains the original principal');

      step = 'let a newly issued code expire';
      await sleep(4_100);
      assertState((await send(email)).status === 202, 'expiration fixture gets a fresh code');
      const expired = await readCode(loginMarker, new Set([signIn.id, repeatCode.id]));
      const ttl = Number(process.env.LOCAL_NUMERIC_OTP_TTL);
      assertState(Number.isSafeInteger(ttl) && ttl > 0, 'provider OTP expiration is explicitly configured');
      await sleep(ttl * 1_000 + 100);
      const denied = await verify(makeClient(), expired.code);
      assertState(denied.error && !denied.data.session, 'an expired code cannot issue a session');

      step = 'establish a first password through verified recovery';
      const recoveryProvider = makeClient();
      const recoveryUrl = base + '/reset';
      const recovery = createIdentityAuth({ supabase: recoveryProvider, verificationUrl: callback, recoveryUrl });
      const password = randomUUID() + 'L9!';
      const passwordClient = makeClient();
      const before = await passwordClient.auth.signInWithPassword({ email, password });
      assertState(before.error && !before.data.session, 'the password is not usable before recovery');
      const request = await recovery.requestRecovery(email);
      assertState(!request.error && !(await recovery.getSession()).data.session,
        'requesting recovery does not create a session');
      const priorMessages = new Set([signup.id, signIn.id, repeatCode.id, expired.id]);
      const mail = await localMail([email], 'recovery', recoveryUrl, undefined, priorMessages);
      const landing = await follow(mail.get(email), recoveryUrl);
      const exchange = await recovery.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      assertState(!exchange.error && exchange.data.session?.user.id === principal,
        'recovery confirms the original passwordless principal');
      const operation = createPasswordRecovery(recoveryProvider, exchange.data.session);
      await operation.updatePassword(password, password);
      await operation.revokeSessions();
      const signInWithPassword = await passwordClient.auth.signInWithPassword({ email, password });
      assertState(!signInWithPassword.error && signInWithPassword.data.session?.user.id === principal,
        'the new password proves the same principal through the password grant used for deletion');
      console.log('PASS passwordless account establishes a first password through verified recovery');

      if (process.env.LOCAL_PASSWORDLESS_DELETION_READINESS === 'true') {
        step = 'check deletion readiness for the recovered account';
        const { hooks } = await import('../../backend/dist/hooks.js');
        const { listSubscriptions, cancelSubscription, deleteUserData } = hooks;
        try {
          hooks.listSubscriptions = async uid => {
            assertState(uid === principal, 'readiness checks the recovered principal');
            return [];
          };
          hooks.cancelSubscription = hooks.deleteUserData = async () => {
            assert.fail('readiness must not mutate billing or product data');
          };
          const readiness = await get(apiUrl + '/account/deletion-readiness', {
            headers: { authorization: 'Bearer ' + signInWithPassword.data.session.access_token },
          });
          assertState(readiness.ok && (await readiness.json()).canRequestDeletion === true,
            'the recovered principal can request deletion with synthetic host hooks');
        } finally {
          Object.assign(hooks, { listSubscriptions, cancelSubscription, deleteUserData });
        }
        console.log('PASS recovered passwordless account reaches read-only deletion readiness');
      }
    }
    console.log('PASS numeric registration and sign-in via Identity API, GoTrue and Mailpit: confirmed email, session issuance, replay denial, stable principal and neutral unknown sign-in');
    if (lifecycle) console.log('PASS provider resend protection and code expiration');
    step = 'check the provider issued exactly one concurrent session';
    assertState(sessions.length === 1, `expected one provider session, received ${sessions.length}`);
    if (lifecycle) console.log('PASS exactly one concurrent redemption');
  } catch (error) {
    console.error(`FAIL numeric email OTP at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if (api) await new Promise(resolve => api.close(resolve));
  }
}
const oneOrder = async (first) => {
  let step = 'signup fixture';
  try {
    const nonce = randomUUID();
    const old = `old-${nonce}@identity.invalid`;
    const next = `new-${nonce}@identity.invalid`;
    const restoreFixture = first === 'old' && Boolean(process.env.LOCAL_RESTORE_ACCOUNT_FILE);
    const password = restoreFixture ? process.env.LOCAL_RESTORE_FIXTURE_PASSWORD : randomUUID() + 'F9!';
    const supabase = createClient(base,'synthetic-local-publishable-key',{auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false}});
    const identity = createIdentityAuth({supabase,verificationUrl:callback,recoveryUrl:base + '/reset'});
    const signup = await identity.signUp(old,password);
    assertState(!signup.error && signup.data.user?.id, 'synthetic signup succeeds');
    step = 'signup confirmation through synthetic mailbox';
    const signupMail = await localMail([old], 'signup');
    const signupReturn = await follow(signupMail.get(old));
    const signupCode = signupReturn.searchParams.get('code');
    assertState(signupCode, 'signup confirmation provides a PKCE code');
    const confirmed = await identity.exchangeCallbackCode(signupCode);
    assertState(!confirmed.error && confirmed.data.user?.id === signup.data.user.id, 'signup callback confirms the original principal');
    const signed = await identity.signIn(old,password);
    assertState(!signed.error && signed.data.session?.access_token, 'synthetic sign-in succeeds');
    const original = signed.data.session;
    const same = async (email) => {
      const verified = await supabase.auth.getUser(original.access_token);
      assertState(!verified.error && verified.data.user?.id === original.user.id && verified.data.user.email === email, 'provider returns expected email and original principal');
    };
    step = 'pending request';
    assertState((await identity.requestEmailChange(next, original)).pending === true, 'Identity reports pending');
    await same(old);
    step = 'mail capture';
    const urls = await localMail([old,next], 'email_change');
    assertState(urls.get(old).href!==urls.get(next).href,'both addresses receive distinct confirmations');
    step = 'first provider confirmation';
    const intermediate=await follow(urls.get(first==='old'?old:next));
    assertState(!intermediate.searchParams.get('code'),'first confirmation issues no PKCE code');
    await same(old);
    step = 'second provider confirmation and Identity PKCE exchange';
    const complete = await follow(urls.get(first==='old'?next:old));
    const code = complete.searchParams.get('code');
    assertState(code,'second confirmation supplies a PKCE code');
    const result = await identity.exchangeCallbackCode(code);
    assertState(!result.error && result.data.user?.id === original.user.id && result.data.user.email === next && !!result.data.user.email_confirmed_at, 'Identity exchanges callback code for same verified principal with new address');
    await same(next);
    if (restoreFixture) {
      writeFileSync(process.env.LOCAL_RESTORE_ACCOUNT_FILE,
        JSON.stringify({ accountId: original.user.id, email: next }), { mode: 0o600, flag: 'wx' });
    }
    console.log(`PASS ${first}-address-first: separate synthetic mail, unchanged after first, verified new address on same principal after second + SDK exchange`);
  } catch (error) {
    console.error(`FAIL ${first}-address-first at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode=1;
  }
};
// Test authenticator only. The two secrets come from provider enrollment of
// the synthetic account, are never printed, and live only in process memory.
function fixtureAuthenticatorCode(secret, period) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const encoded = secret.replace(/=+$/, '').toUpperCase();
  assertState(/^[A-Z2-7]{16,128}$/.test(encoded), 'provider returned a synthetic authenticator secret');
  let bits = 0;
  let buffer = 0;
  const bytes = [];
  for (const char of encoded) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >>> bits) & 255);
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(period));
  const mac = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  const offset = mac.at(-1) & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const notificationAssertions = process.env.LOCAL_SECURITY_NOTIFICATIONS === 'true';
async function countSecurityNotices(marker, address, excluded = []) {
  const list = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
  let count = 0;
  for (const message of list.messages ?? []) {
    const detail = await (await get('http://127.0.0.1:38025/api/v1/message/' +
      encodeURIComponent(message.ID))).json();
    if (!(detail.HTML ?? '').includes('data-identity-template="' + marker + '"')) continue;
    assertState(message.To?.length === 1 && message.To[0].Address === address,
      'the tracked security notice reached only the intended synthetic mailbox');
    assertState(!/<(?:a|img|iframe|script|form)\b|https?:\/\//i.test(detail.HTML) &&
      !excluded.some(secret => secret && detail.HTML.includes(secret)),
      'a security notice must not expose secrets, links, embedded assets or actions');
    count++;
  }
  return count;
}

async function expectSecurityNotices(marker, address, count, excluded = [], quiet = false) {
  // Sender is synchronous in the tested provider; allow for mailbox indexing.
  // A zero-count assertion samples several times instead of racing delivery.
  let observed = -1;
  for (let index=0; index<(quiet ? 3 : 30); index++) {
    observed = await countSecurityNotices(marker, address, excluded);
    if (observed > count || (!quiet && observed === count)) break;
    await sleep(150);
  }
  assertState(observed === count, 'expected security notice count for the observed action');
}

async function qualifyBackupTotp() {
  let step = 'confirm synthetic sign-up';
  try {
    const client = () => createIdentityAuth({
      supabase: createClient(base, 'synthetic-local-publishable-key', {
        auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
      }),
      verificationUrl: callback,
      recoveryUrl: base + '/reset',
    });
    const identity = client();
    const email = `backup-${randomUUID()}@identity.invalid`;
    const password = randomUUID() + 'F9!';
    const signup = await identity.signUp(email, password);
    const uid = signup.data?.user?.id;
    assertState(!signup.error && uid, 'synthetic registration succeeds');
    const signupMail = await localMail([email], 'signup');
    const landing = await follow(signupMail.get(email));
    const confirmed = await identity.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
    assertState(!confirmed.error && confirmed.data.user?.id === uid, 'confirmed expected synthetic account');
    const period = () => Math.floor(Date.now() / 30_000);
    let notices = 0;
    const enroll = async label => {
      const { data, error } = await identity.mfa.enrollTotp(label);
      assertState(!error && data?.type === 'totp' && typeof data.totp?.secret === 'string', 'provider enrollment succeeds');
      if (notificationAssertions) {
        await expectSecurityNotices('security-authenticator-added', email, notices, [data.totp.secret], true);
      }
      const window = period();
      const verified = await identity.mfa.verifyTotp(data.id, fixtureAuthenticatorCode(data.totp.secret, window));
      assertState(!verified.error, 'provider verifies the enrolled factor');
      if (notificationAssertions) {
        await expectSecurityNotices('security-authenticator-added', email, ++notices, [data.totp.secret]);
      }
      return { id: data.id, secret: data.totp.secret, window };
    };
    const assurance = async (flow, level) => {
      const { data, error } = await flow.mfa.assurance();
      assertState(!error && data?.currentLevel === level, 'provider reports expected session assurance');
    };
    step = 'enroll primary then distinct backup';
    await assurance(identity, 'aal1');
    const primary = await enroll('Synthetic primary');
    await assurance(identity, 'aal2');
    const backup = await enroll('Synthetic independent backup');
    assertState(primary.id !== backup.id && primary.secret !== backup.secret, 'backup is independent of primary');
    step = 'verify a fresh password sign-in remains AAL1';
    const fresh = client();
    const freshSignIn = await fresh.signIn(email, password);
    assertState(!freshSignIn.error && freshSignIn.data.user?.id === uid, 'fresh sign-in is the same account');
    await assurance(fresh, 'aal1');
    const denied = await fresh.mfa.enrollTotp('Must require step-up');
    assertState(denied.error?.status === 403 && denied.error?.code === 'insufficient_aal', 'provider requires AAL2 before adding another factor');
    await assert.rejects(fresh.mfa.unenrollFactor(primary.id),
      error => error?.code === 'insufficient_aal',
      'provider also requires AAL2 to remove an existing verified factor');
    if (notificationAssertions) await expectSecurityNotices('security-authenticator-removed', email, 0, [], true);
    const factors = await fresh.mfa.listFactors();
    assertState(!factors.error && factors.data.totp.length === 2 &&
      factors.data.totp.some(item => item.id === primary.id) &&
      factors.data.totp.some(item => item.id === backup.id), 'only the two verified factors appear');
    step = 'step up using a fresh backup authenticator code';
    if (period() === backup.window) await sleep((backup.window + 1) * 30_000 - Date.now() + 150);
    const backupVerify = await fresh.mfa.verifyTotp(backup.id, fixtureAuthenticatorCode(backup.secret, period()));
    assertState(!backupVerify.error, 'provider accepts the independently enrolled backup');
    await assurance(fresh, 'aal2');
    const after = await fresh.getSession();
    assertState(!after.error && after.data.session?.user.id === uid, 'AAL2 session still belongs to the original account');
    step = 'verify the provider default keeps code enrollment off';
    const codeEnrollment = await get(base+'/auth/v1/factors/recovery-codes',{
      method:'POST',headers:{authorization:'Bearer '+after.data.session.access_token,'content-type':'application/json'},body:'{}',
    });
    const codePolicy = await codeEnrollment.json();
    assertState(codeEnrollment.status===422 && codePolicy.error_code==='mfa_recovery_codes_enroll_not_enabled' &&
      !Object.hasOwn(codePolicy,'codes'),'no recovery codes are issued by this disposable configuration');
    step = 'remove primary after backup step-up';
    await fresh.mfa.unenrollFactor(primary.id);
    if (notificationAssertions) {
      await expectSecurityNotices('security-authenticator-removed', email, 1,
        [primary.id, primary.secret, backup.secret], true);
      console.log('PASS authenticator-removed notice: denied removal sends none; authorized removal sends one safe notice to the same account');
    }
    const remaining = await fresh.mfa.listFactors();
    assertState(!remaining.error && remaining.data.totp.length === 1 &&
      remaining.data.totp[0].id === backup.id, 'only the verified backup remains');
    console.log('PASS backup authenticator: separate factors, AAL1 cannot add or remove verified factors, backup grants AAL2 and remains verified after primary removal');
    if (notificationAssertions) {
      console.log('PASS authenticator-added notices: no notice for pending enrollment; a safe notice for each verified factor only');
    }
  } catch (error) {
    console.error(`FAIL backup authenticator at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  }
}

async function qualifyPasswordStorage() {
  const sharedSyntheticPassword = randomUUID() + 'T9!';
  let step = 'create first fixture account';
  try {
    for (const suffix of ['a','b']) {
      const email = `salt-probe-${suffix}@identity.invalid`;
      step = 'create and confirm disposable account '+suffix;
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const flow = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const signup = await flow.signUp(email,sharedSyntheticPassword);
      const uid = signup.data.user?.id;
      assertState(!signup.error && uid,'synthetic signup succeeds');
      const landing = await follow((await localMail([email],'signup')).get(email));
      const checked = await flow.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      assertState(!checked.error && checked.data.session?.user.id===uid,'synthetic account confirmation succeeds');
      step = 'authenticate correct and incorrect passwords on account '+suffix;
      const independent = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const wrong = await independent.auth.signInWithPassword({email,password:randomUUID()+'T9!'});
      assertState(wrong.error && !wrong.data.session,'nonmatching password is denied');
      const right = await independent.auth.signInWithPassword({email,password:sharedSyntheticPassword});
      assertState(!right.error && right.data.session?.user.id===uid,'matching password authenticates only the expected account');
    }
    step = 'check the disposable provider password byte boundary';
    for (const [suffix,tail] of [['ascii','x'.repeat(36)], ['utf8','é'.repeat(18)]]) {
      const allowed = randomUUID()+tail;
      const client = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const result = await client.auth.signUp({
        email:`password-limit-${suffix}@identity.invalid`,password:allowed,
        options:{emailRedirectTo:callback},
      });
      assertState(!result.error && result.data.user?.id && !result.data.session,'provider accepts a 72-byte new password at signup');
      const rejected = await client.auth.signUp({
        email:`password-over-${suffix}@identity.invalid`,password:allowed+'x',
        options:{emailRedirectTo:callback},
      });
      assertState(rejected.error?.code==='validation_failed' && !rejected.data.user && !rejected.data.session,
        'provider rejects a 73-byte new password without creating a user');
    }
    console.log('PASS disposable Auth matches 72/73-byte new-password limits for ASCII and UTF-8');
    console.log('PASS disposable Auth password validation for two confirmed synthetic accounts');
  } catch (err) {
    throw Error('Password storage qualification failed during '+step+': '+(err?.code==='ERR_ASSERTION'?err.message:err?.name));
  }
}

// Provider-issued confirmation links only; never print a URL or credential.
async function qualifySignupLinkLifecycle() {
  let step = 'read the disposable email lifetime';
  try {
    const ttl = Number(process.env.LOCAL_EMAIL_LINK_TTL);
    assertState(Number.isSafeInteger(ttl) && ttl >= 10 && ttl <= 30, 'a bounded disposable lifetime is configured');
    const enroll = async () => {
      const client = createIdentityAuth({
        supabase: createClient(base, 'synthetic-local-publishable-key', {
          auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
        }),
        verificationUrl: callback,
        recoveryUrl: base + '/reset',
      });
      const email = `signup-life-${randomUUID()}@identity.invalid`;
      const password = randomUUID() + 'F9!';
      const issuedAfter = performance.now();
      const signup = await client.signUp(email, password);
      assertState(!signup.error && signup.data?.user?.id && !signup.data.session,
        'synthetic signup exists without an authenticated session');
      const url = (await localMail([email], 'signup')).get(email);
      return { client, email, password, uid: signup.data.user.id, url, issuedAfter };
    };
    const requiresNewLink = async url => {
      const destination = await follow(url);
      const fragment = new URLSearchParams(destination.hash.slice(1));
      assertState((destination.searchParams.get('error_code') ?? fragment.get('error_code')) === 'otp_expired',
        'provider denies the unavailable confirmation');
      for (const part of [destination.searchParams, fragment]) {
        assertState(['code', 'access_token', 'refresh_token'].every(key => !part.has(key)),
          'a denied confirmation returns no code or session credentials');
      }
    };

    step = 'leave a distinct unconfirmed signup link unused until expiry';
    const expired = await enroll();
    await sleep(ttl * 1000 + 250);
    await requiresNewLink(expired.url);
    const stillUnverified = await expired.client.signIn(expired.email, expired.password);
    assertState(stillUnverified.error && !stillUnverified.data?.session,
      'expired confirmation does not verify the account');

    step = 'follow a fresh confirmation on the enrolled PKCE client';
    const fresh = await enroll();
    const destination = await follow(fresh.url);
    const code = destination.searchParams.get('code');
    assertState(code, 'provider returned a PKCE code at the exact verification callback');
    const verified = await fresh.client.exchangeCallbackCode(code);
    assertState(!verified.error && verified.data.session?.user.id === fresh.uid &&
      verified.data.user?.email_confirmed_at, 'the original signup is verified and authenticated');

    step = 'verify the already-confirmed link cannot issue another credential';
    await requiresNewLink(fresh.url);
    assertState(performance.now() - fresh.issuedAfter < ttl * 1000,
      'the second confirmation was denied inside the link lifetime, not due to expiration');
    console.log('PASS signup link lifecycle: unused expired confirmation cannot verify an account; fresh PKCE confirmation verifies only its signup and is single use');
  } catch (error) {
    console.error(`FAIL signup link lifecycle at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  }
}

// The test reads only narrow aggregate counts from its dedicated loopback DB.
async function assertCommittedRecoveryAudit(uid, requests, completions) {
  const psql = process.env.LOCAL_RECOVERY_AUDIT_PSQL;
  if (!psql) return;
  assertState(typeof uid === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(uid),
    'fixture account has a valid identifier');
  const { stdout } = await promisify(execFile)(psql, [
    '-XwAt', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', '38432', '-U', 'postgres', '-d', 'postgres',
    '-c', `SELECT count(*) FILTER (WHERE payload->>'action' = 'user_recovery_requested')
                  || ':' ||
                  count(*) FILTER (WHERE payload->>'action' = 'user_updated_password')
           FROM auth.audit_log_entries WHERE payload->>'actor_id' = '${uid}'`,
  ], {
    cwd: process.cwd(),
    env: {
      HOME: process.cwd(),
      PGPASSWORD: readFileSync('pg-password', 'utf8').trim(),
      PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=3000',
      PGCONNECT_TIMEOUT: '3',
    },
    timeout: 4000,
    maxBuffer: 4096,
  });
  assertState(stdout.trim() === `${requests}:${completions}`,
    'committed recovery request and password-update audit counts match this phase');
}

async function qualifyPasswordRecovery() {
  let step = 'confirm synthetic sign-up';
  try {
    const recoveryUrl = base + '/reset';
    const makeClient = () => {
      const provider = createClient(base, 'synthetic-local-publishable-key', {
        auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
      });
      return { provider, flow: createIdentityAuth({ supabase: provider, verificationUrl: callback, recoveryUrl }) };
    };
    const initial = makeClient();
    const other = makeClient();
    const recovery = makeClient();
    const email = `recovery-${randomUUID()}@identity.invalid`;
    const originalPassword = randomUUID() + 'D3!';
    const newPassword = randomUUID() + 'L9!';
    const expectRecoveryNoticeCount = async (count, quiet = true) => {
      if (notificationAssertions) await expectSecurityNotices('security-password-changed',
        email, count, [originalPassword, newPassword], quiet);
    };
    const signup = await initial.flow.signUp(email, originalPassword);
    const uid = signup.data?.user?.id;
    assertState(!signup.error && uid, 'synthetic registration succeeds');
    const signupMail = await localMail([email], 'signup');
    const signedUp = await follow(signupMail.get(email));
    const confirmation = await initial.flow.exchangeCallbackCode(signedUp.searchParams.get('code') ?? '');
    assertState(!confirmation.error && confirmation.data.user?.id === uid, 'synthetic account confirmed');
    const prior = await other.flow.signIn(email, originalPassword);
    assertState(!prior.error && prior.data.session?.user.id === uid && prior.data.session.refresh_token, 'a separate active session exists before recovery');

    const ttl = Number(process.env.LOCAL_EMAIL_LINK_TTL ?? 0);
    const verifyDeniedRecoveryLink = async url => {
      const denied = await follow(url,recoveryUrl);
      const errorCode = new URLSearchParams(denied.hash.slice(1)).get('error_code') ??
        denied.searchParams.get('error_code');
      assertState(errorCode==='otp_expired' && !denied.searchParams.has('code') &&
        !new URLSearchParams(denied.hash.slice(1)).has('access_token'),'provider denies unavailable link without a recovery credential');
    };
    if (ttl > 0) {
      step = 'wait for configured lifetime of a separate synthetic recovery link';
      const timed = makeClient();
      const timedEmail = `recovery-expiry-${randomUUID()}@identity.invalid`;
      const timedSignup = await initial.flow.signUp(timedEmail,randomUUID()+'R4!');
      assertState(!timedSignup.error && timedSignup.data?.user?.id,'separate synthetic signup succeeds');
      const timedSignupMail = await localMail([timedEmail],'signup');
      const timedLanding = await follow(timedSignupMail.get(timedEmail));
      const timedConfirmation = await initial.flow.exchangeCallbackCode(timedLanding.searchParams.get('code') ?? '');
      assertState(!timedConfirmation.error && timedConfirmation.data.session?.user.id===timedSignup.data.user.id,'separate test account is verified');
      assertState(!(await timed.flow.requestRecovery(timedEmail)).error,'provider accepts the synthetic recovery request');
      const timedMail = await localMail([timedEmail],'recovery',recoveryUrl);
      await sleep(ttl * 1000 + 250);
      await verifyDeniedRecoveryLink(timedMail.get(timedEmail));
      assertState(!(await timed.flow.getSession()).data.session,'expired recovery creates no session');
      await expectRecoveryNoticeCount(0);
    }

    step = 'request and redeem recovery through the exact local HTTPS callback';
    await assertCommittedRecoveryAudit(uid, 0, 0);
    const requested = await recovery.flow.requestRecovery(email);
    assertState(!requested.error && !(await recovery.flow.getSession()).data.session, 'request alone does not create a recovery session');
    await assertCommittedRecoveryAudit(uid, 1, 0);
    await expectRecoveryNoticeCount(0);
    const recoveryMail = await localMail([email], 'recovery', recoveryUrl);
    const resumed = await follow(recoveryMail.get(email), recoveryUrl);
    const exchanged = await recovery.flow.exchangeCallbackCode(resumed.searchParams.get('code') ?? '');
    assertState(!exchanged.error && exchanged.data.session?.user.id === uid, 'the provider issues a recovery session for the same account');

    await assertCommittedRecoveryAudit(uid, 1, 0);

    if (ttl > 0) {
      step = 'verify a consumed recovery link is no longer available';
      await verifyDeniedRecoveryLink(recoveryMail.get(email));
      console.log('PASS recovery link lifetime: expired unused and previously consumed links produce no recovery credential');
    }
    step = 'update password and sign out globally';
    const operation = createPasswordRecovery(recovery.provider, exchanged.data.session);
    if (notificationAssertions) {
      step = 'verify an unchanged password is rejected with no notice';
      await assert.rejects(operation.updatePassword(originalPassword, originalPassword),
        error => error?.code === 'same_password',
        'provider rejects a reset to the existing password');
      await expectRecoveryNoticeCount(0);
      step = 'verify a completed password reset sends the tracked notice';
    }
    await operation.updatePassword(newPassword, newPassword);
    await expectRecoveryNoticeCount(1, false);
    await operation.revokeSessions();
    assertState(!(await recovery.flow.getSession()).data.session, 'the recovery session clears locally');
    const previousRefresh = await other.provider.auth.refreshSession(prior.data.session);
    assertState(previousRefresh.error && !previousRefresh.data.session, 'the pre-existing session cannot refresh');

    step = 'verify old password fails and new password works';
    const verifier = makeClient();
    const oldLogin = await verifier.flow.signIn(email, originalPassword);
    assertState(oldLogin.error && !oldLogin.data.session, 'provider no longer accepts the old password');
    const newLogin = await verifier.flow.signIn(email, newPassword);
    assertState(!newLogin.error && newLogin.data.session?.user.id === uid, 'new password signs in the same account');
    step = 'reconcile committed provider audit after independent recovery checks';
    await assertCommittedRecoveryAudit(uid, 1, 1);
    if (process.env.LOCAL_RECOVERY_AUDIT_PSQL) {
      console.log('PASS recovery audit: one committed request, no password update before completion, one update for the recovered account');
    }
    console.log('PASS standard password recovery: same account on HTTPS callback, new password works, old password and prior session refresh are denied');
    if (notificationAssertions) {
      await expectRecoveryNoticeCount(1);
      console.log('PASS password-reset notice: one secret-free notice to the verified account after a completed reset; none from a request, unavailable link, or unchanged password');
    }
  } catch (error) {
    console.error(`FAIL standard password recovery at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  }
}

async function qualifySignupDomains(admission = false) {
  let step = 'check ordinary account creation for configured domains';
  try {
    const makeClient = () => createIdentityAuth({
      supabase: createClient(base, 'synthetic-local-publishable-key', {
        auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
      }),
      verificationUrl: callback,
      recoveryUrl: base + '/reset',
    });
    const allowed = admission ? 'approved@identity.invalid' : `signup-${randomUUID()}@identity.invalid`;
    const denied = admission ? 'approved@denied.identity.invalid' : `signup-${randomUUID()}@denied.identity.invalid`;
    const unlisted = `signup-${randomUUID()}@unlisted.identity.invalid`;
    const pass = randomUUID() + 'D3!';
    const accepted = makeClient();
    const registration = await accepted.signUp(allowed, pass);
    const uid = registration.data?.user?.id;
    assertState(!registration.error && uid && !registration.data.session, 'allowed signup awaits verification');
    const blocked = admission
      ? [denied, unlisted, 'unapproved@identity.invalid', 'expired@identity.invalid']
      : [denied, unlisted];
    for (const address of blocked) {
      const rejected = await makeClient().signUp(address, pass);
      assertState(rejected.error?.status === 403 && !rejected.data?.user && !rejected.data?.session,
        'provider rejects account creation outside the active signup policy');
    }
    step = 'confirm the allowed account using local mail';
    const mail = await localMail([allowed], 'signup');
    const route = await follow(mail.get(allowed));
    const session = await accepted.exchangeCallbackCode(route.searchParams.get('code') ?? '');
    assertState(!session.error && session.data.session?.user.id === uid, 'allowed signup confirms the same account');
    const inbox = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
    assertState(!inbox.messages.some(message => message.To?.some(recipient =>
      blocked.includes(recipient.Address))), 'rejected signups generated no captured mail');
    console.log(admission
      ? 'PASS invite-only signup: Auth denies unapproved, expired and blocked-domain addresses; approved account still needs verified email'
      : 'PASS signup domains: Auth hook denies configured-deny and unlisted domains; allowed signup confirms on the same account');
  } catch (error) {
    console.error(`FAIL signup domains at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  }
}

async function qualifySessionScopes() {
  let step = 'create separate synthetic accounts and provider sessions';
  let api;
  try {
    if(process.env.LOCAL_API_LOGOUT_SCOPES==='true')api=await openFixtureIdentityApi();
    const newClient = () => {
      const provider = createClient(base, 'synthetic-local-publishable-key', {
        auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
      });
      return { provider, flow: createIdentityAuth({ supabase: provider, verificationUrl: callback, recoveryUrl: base + '/reset' }) };
    };
    const register = async () => {
      const { flow } = newClient();
      const email = `sessions-${randomUUID()}@identity.invalid`;
      const password = randomUUID() + 'F9!';
      const requested = await flow.signUp(email, password);
      const uid = requested.data?.user?.id;
      assertState(!requested.error && uid, 'synthetic registration succeeds');
      const mail = await localMail([email], 'signup');
      const landing = await follow(mail.get(email));
      const verified = await flow.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      assertState(!verified.error && verified.data.session?.user.id === uid, 'expected fixture account is confirmed');
      return { email, password, uid };
    };
    const signIn = async account => {
      const client = newClient();
      const signed = await client.flow.signIn(account.email, account.password);
      assertState(!signed.error && signed.data.session?.user.id === account.uid, 'provider issues an independent session');
      return { ...client, session: signed.data.session, uid: account.uid };
    };
    const stillRefreshes = async client => {
      const refreshed = await client.provider.auth.refreshSession();
      assertState(!refreshed.error && refreshed.data.session?.user.id === client.uid, 'unaffected session refreshes for the same principal');
    };
    const noLongerRefreshes = async client => {
      const refresh = await client.provider.auth.refreshSession(client.session);
      assertState(Boolean(refresh.error) && !refresh.data.session, 'signed-out session does not refresh');
    };
    const logout=async (client,scope)=>{
      if(!api){assertState(!(await client.flow.signOut(scope)).error,'direct provider logout succeeds');return;}
      const response=await get(`http://127.0.0.1:${api.address().port}/auth/logout`,{
        method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+client.session.access_token},
        body:JSON.stringify({scope}),
      });
      const body=await response.json();
      assertState(response.ok && body.scope===scope,'Identity accepts only the requested confirmed scope');
    };
    const account = await register();
    const separate = await register();
    const a = await signIn(account);
    const b = await signIn(account);
    const c = await signIn(account);
    const unrelated = await signIn(separate);

    step = 'sign out only the current session';
    await logout(a,'local');
    if(!api)assertState(!(await a.flow.getSession()).data.session, 'local SDK session clears');
    await noLongerRefreshes(a);
    await stillRefreshes(b);
    await stillRefreshes(c);
    await stillRefreshes(unrelated);
    // Retain the currently issued refresh credential after the previous check.
    c.session = (await c.flow.getSession()).data.session;

    step = 'sign out other sessions of the same account';
    b.session = (await b.flow.getSession()).data.session;
    await logout(b,'others');
    await noLongerRefreshes(c);
    await stillRefreshes(b);
    await stillRefreshes(unrelated);
    if(api){
      step='sign out all sessions of the same account';
      const d=await signIn(account);
      b.session=(await b.flow.getSession()).data.session;
      await logout(b,'global');
      await noLongerRefreshes(b);
      await noLongerRefreshes(d);
      await stillRefreshes(unrelated);
      console.log('PASS Identity API scoped sign-out: local, others and global affect only intended sessions; separate account stays usable');
    } else {
      console.log('PASS scoped sign-out: local affects only current session; others affects only other sessions of the same account; separate account remains active');
    }
  } catch (error) {
    console.error(`FAIL scoped sign-out at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    if(api)await new Promise(resolve=>{api.close(resolve);api.closeAllConnections();});
  }
}

async function qualifyApiSessions() {
  let step = 'start the real Identity API and verify the role boundary';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const make = () => {
      const provider = createClient(base, 'synthetic-local-publishable-key', {
        auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
      });
      return {provider, flow: createIdentityAuth({supabase:provider, verificationUrl:callback, recoveryUrl:base+'/reset'})};
    };
    const createAccount = async () => {
      const {flow} = make();
      const email = `api-session-${randomUUID()}@identity.invalid`;
      const password = randomUUID() + 'F9!';
      const signup = await flow.signUp(email,password);
      const uid = signup.data?.user?.id;
      assertState(!signup.error && uid, 'synthetic signup succeeds');
      const mail = await localMail([email], 'signup');
      const confirmed = await follow(mail.get(email));
      const result = await flow.exchangeCallbackCode(confirmed.searchParams.get('code') ?? '');
      assertState(!result.error && result.data.session?.user.id === uid, 'synthetic account confirmed');
      return {email,password,uid};
    };
    const signIn = async account => {
      const client = make();
      const response = await client.flow.signIn(account.email,account.password);
      assertState(!response.error && response.data.session?.user.id === account.uid, 'independent session belongs to the intended account');
      return {...client,session:response.data.session};
    };
    const send = (client,path,method='GET') => get(apiUrl+path,{
      method,headers:{authorization:'Bearer '+client.session.access_token},
    });
    const inventory = async client => {
      const response = await send(client,'/account/sessions');
      assertState(response.ok, 'Identity API returns the authenticated inventory');
      const data = (await response.json()).sessions;
      assertState(Array.isArray(data) && data.filter(row=>row.current_session===true).length===1,
        'the actual DB has exactly one current session for this view');
      return data;
    };
    const sessionId = rows => rows.find(row=>row.current_session===true).id;
    const subject = await createAccount();
    const unrelated = await createAccount();
    const caller = await signIn(subject);
    const intended = await signIn(subject);
    const foreign = await signIn(unrelated);
    step = 'verify each inventory only contains its own sessions';
    const calling = await inventory(caller);
    const targetId = sessionId(await inventory(intended));
    const foreignId = sessionId(await inventory(foreign));
    const metadata = process.env.LOCAL_API_SESSION_METADATA === 'true';
    const inventoryRpc = metadata ? 'identity_list_session_metadata' : 'identity_list_sessions';
    const anonymousRpc = await get(base+'/rest/v1/rpc/'+inventoryRpc, {
      method: 'POST', headers: {'content-type':'application/json'},
      body: JSON.stringify({p_user:subject.uid,p_current:sessionId(calling)}),
    });
    assertState(anonymousRpc.status===401 || anonymousRpc.status===403 || anonymousRpc.status===404,
      'the anonymous database role cannot call the session inventory RPC');
    assertState(calling.some(row=>row.id===targetId) && !calling.some(row=>row.id===foreignId),
      'the first account lists its own other session but not another account');
    if (metadata) {
      assertState(calling.every(row=>row.session_kind==='account' &&
        Object.keys(row).sort().join(',')==='created_at,current_session,id,last_refreshed_at,session_kind,updated_at'),
        'metadata exposes only approved session fields');
      const rotated = await intended.provider.auth.refreshSession(intended.session);
      assertState(!rotated.error && rotated.data.session?.user.id===subject.uid,'provider refreshes only the same subject');
      intended.session = rotated.data.session;
      const refreshed = (await inventory(caller)).find(row=>row.id===targetId);
      assertState(typeof refreshed?.last_refreshed_at==='string' &&
        Number.isFinite(Date.parse(refreshed.last_refreshed_at)),'scope-limited inventory records the provider refresh time');
      console.log('PASS private session metadata: exact field projection, same-account last refresh, and peer exclusion');
    }
    step = 'verify own recorded sign-in dates without treating provider-only sessions as history';
    const path = '/account/recorded-password-sign-ins';
    const recorded = async (client, expected) => {
      const response = await send(client, path);
      const data = response.ok && await response.json();
      assertState(response.ok && response.headers.get('cache-control') === 'no-store' &&
        data.source === 'identity_api_password' && data.days === 30 && data.entries.length === expected,
        'only recorded API password sign-ins are listed for the authenticated account');
      assertState(data.entries.every(entry => Object.keys(entry).join() === 'signed_in_at' &&
        Number.isFinite(Date.parse(entry.signed_in_at))), 'no audit or device details leave the API');
    };
    await recorded(caller, 0);
    const passwordApiSignIn = account => get(apiUrl + '/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: account.email, password: account.password }),
    });
    assertState((await passwordApiSignIn(subject)).ok, 'first account signs in through the Identity API');
    assertState((await passwordApiSignIn(subject)).ok, 'second recorded event belongs to first account');
    assertState((await passwordApiSignIn(unrelated)).ok, 'unrelated sign-in has its own Identity record');
    await recorded(caller, 2);
    await recorded(foreign, 1);
    assertState((await get(apiUrl + path)).status === 401, 'unsigned history is not available');
    step = 'revoke only the chosen same-account session';
    assertState((await send(caller,'/account/sessions/'+foreignId,'DELETE')).status===404,
      'another account is not a valid target');
    assertState((await send(caller,'/account/sessions/'+targetId,'DELETE')).status===204,
      'an authenticated caller revokes its own other session');
    assertState(!(await inventory(caller)).some(row=>row.id===targetId), 'the database no longer lists the revoked session');
    assertState((await send(intended,'/account/sessions')).status===401, 'the revoked client cannot use the Identity API');
    assertState((await send(intended,path)).status===401, 'a revoked session cannot read recorded history');
    await recorded(caller, 2);
    console.log('PASS recorded Identity password sign-ins: caller-scoped date-only responses, no provider-only entries, and revoked-session denial');
    assertState(!(await intended.provider.auth.refreshSession(intended.session)).data.session, 'the revoked session cannot refresh with Auth');
    assertState(sessionId(await inventory(foreign))===foreignId, 'the separate account still has its original session');
    step = 'verify a single matching audit event';
    const audit = await get(base+'/rest/v1/identity_audit_log?select=action,user_id&action=eq.session_revoked',{
      headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
    });
    assertState(audit.ok, 'the disposable service role can read audit events');
    const rows = await audit.json();
    assertState(rows.length===1 && rows[0].user_id===subject.uid, 'only the successful revoke wrote its audit event');
    console.log('PASS Identity API sessions: real Auth and PostgREST list only own sessions, revoke only selected same-account session, deny stale session, preserve separate account, and record one audit event');
  } catch (error) {
    console.error(`FAIL Identity API sessions at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if (api) await new Promise(resolve => api.close(resolve));
  }
}

async function qualifyApiPasswordChange() {
  let step = 'start Identity API and sign in test sessions';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const make = () => {
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      return {provider,flow:createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'})};
    };
    const first = make();
    const prior = make();
    const email = `api-password-${randomUUID()}@identity.invalid`;
    const current = randomUUID() + 'G7!';
    const replacement = randomUUID() + 'Z8!';
    const signup = await first.flow.signUp(email,current);
    const uid = signup.data?.user?.id;
    assertState(!signup.error && uid,'synthetic signup succeeds');
    const signupMail = await localMail([email],'signup');
    const initial = await follow(signupMail.get(email));
    const confirmation = await first.flow.exchangeCallbackCode(initial.searchParams.get('code') ?? '');
    assertState(!confirmation.error && confirmation.data.session?.user.id===uid,'expected account confirmed');
    let original = await prior.flow.signIn(email,current);
    assertState(!original.error && original.data.session?.user.id===uid,'separate prior session signed in');
    let authorized = confirmation.data.session.access_token;
    const submit = (password, token = authorized) => get(apiUrl+'/auth/change-password',{
      method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:JSON.stringify({current_password:password,new_password:replacement}),
    });
    if (notificationAssertions) {
      step = 'verify the password change needs the original checked MFA session';
      const { data: factor, error } = await first.flow.mfa.enrollTotp('Synthetic password fixture');
      assertState(!error && factor?.totp?.secret, 'synthetic MFA enrollment started');
      const verified = await first.flow.mfa.verifyTotp(factor.id,
        fixtureAuthenticatorCode(factor.totp.secret, Math.floor(Date.now() / 30_000)));
      assertState(!verified.error, 'synthetic MFA proof succeeded');
      const upgraded = await first.flow.getSession();
      assertState(!upgraded.error && upgraded.data.session?.user.id === uid, 'MFA session is the same account');
      authorized = upgraded.data.session.access_token;
      // Enrollment itself can revoke earlier sessions. Obtain the separate AAL1
      // control after enrolling so it tests the subsequent password boundary.
      original = await prior.flow.signIn(email, current);
      assertState(!original.error && original.data.session?.user.id === uid,
        'separate post-enrollment AAL1 session belongs to the same account');
      const lowerAssurance = await submit(current, original.data.session.access_token);
      assertState([401,403].includes(lowerAssurance.status), 'old AAL1 session cannot change password');
      step = 'verify an older authorized AAL2 session cannot bypass provider reauthentication';
      const sessionId = JSON.parse(Buffer.from(authorized.split('.')[1], 'base64url')).session_id;
      const setFixtureAge = async requires => {
        const response = await get(base+'/rest/v1/rpc/fixture_identity_set_password_session_age', {
          method: 'POST', headers: {
            authorization: 'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY, 'content-type': 'application/json',
          },
          body: JSON.stringify({p_user: uid, p_session: sessionId, p_requires_reauthentication: requires}),
        });
        assertState(response.ok && await response.json() === true, 'disposable session fixture was set');
      };
      await setFixtureAge(true);
      try {
        const staleProof = await submit(current);
        assertState(staleProof.status === 409 &&
          (await staleProof.json()).error === 'password_reauthentication_required',
          'actual provider reauthentication request is respected without admin fallback');
        await expectSecurityNotices('security-password-changed', email, 0, [current, replacement], true);
      } finally {
        await setFixtureAge(false);
      }
    }
    step = 'reject an incorrect current password without changing the account';
    const denied = await submit('incorrect synthetic password');
    assertState(denied.status===401 && (await denied.json()).error==='current_password_invalid',
      'wrong current password is rejected');
    const before = await prior.provider.auth.refreshSession();
    assertState(!before.error && before.data.session?.user.id===uid,'an unrelated action did not revoke the prior session');
    if (notificationAssertions) {
      await expectSecurityNotices('security-password-changed', email, 0, [current, replacement], true);
    }
    step = 'accept authenticated password change and confirm global sign-out';
    const accepted = await submit(current);
    const result = await accepted.json();
    assertState(accepted.ok && result.updated===true && result.signedOut===true,
      `expected confirmation (HTTP ${accepted.status}, ${typeof result.error==='string' && /^[a-z_]+$/.test(result.error) ? result.error : 'no error code'})`);
    const stale = await prior.provider.auth.refreshSession(before.data.session);
    assertState(stale.error && !stale.data.session,'the existing session cannot refresh after password change');
    const fresh = make();
    const oldAttempt = await fresh.flow.signIn(email,current);
    assertState(oldAttempt.error && !oldAttempt.data.session,'old password no longer signs in');
    const newAttempt = await fresh.flow.signIn(email,replacement);
    assertState(!newAttempt.error && newAttempt.data.session?.user.id===uid,'new password signs in the same account');
    step = 'verify one corresponding audit action';
    const audit = await get(base+'/rest/v1/identity_audit_log?select=user_id&action=eq.password_changed',{
      headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
    });
    const entries = await audit.json();
    assertState(audit.ok && entries.length===1 && entries[0].user_id===uid,'successful password change is audited once');
    console.log('PASS authenticated password change: incorrect current password denied, new password verified for the same account, old sessions revoked, and one audit event');
    if (notificationAssertions) {
      step = 'verify the existing device cannot change password below AAL2 and the successful API action alerts once';
      await expectSecurityNotices('security-password-changed', email, 1, [current, replacement]);
      console.log('PASS password-changed notice: guarded Identity update from the same AAL2 session sent one safe notice, not the rejected actions');
    }
  } catch (error) {
    console.error(`FAIL authenticated password change at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if(api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyPolicyReceipts() {
  let api;
  let step = 'create two synthetic, provider-confirmed accounts';
  try {
    api = await openFixtureIdentityApi();
    const endpoint = `http://127.0.0.1:${api.address().port}/account/policy-receipts`;
    const createAccount = async () => {
      const provider = createClient(base, 'synthetic-local-publishable-key', {
        auth: {flowType:'pkce', detectSessionInUrl:false, persistSession:false, autoRefreshToken:false},
      });
      const flow = createIdentityAuth({supabase:provider, verificationUrl:callback, recoveryUrl:base+'/reset'});
      const email = `policy-${randomUUID()}@identity.invalid`;
      const result = await flow.signUp(email, randomUUID()+'R7!');
      const uid = result.data?.user?.id;
      assertState(!result.error && uid, 'synthetic signup succeeded');
      const landing = await follow((await localMail([email], 'signup')).get(email));
      const confirmed = await flow.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      assertState(!confirmed.error && confirmed.data.session?.user.id===uid, 'synthetic account confirmed');
      return {uid, token:confirmed.data.session.access_token, flow};
    };
    const caller = await createAccount();
    const peer = await createAccount();
    const request = (account, body) => get(endpoint, {
      headers: {...(account ? {authorization:'Bearer '+account.token} : {}),
        ...(body ? {'content-type':'application/json'} : {})},
      ...(body ? {method:'POST',body:JSON.stringify(body)} : {}),
    });
    step = 'read exact current publication and reject stale or confused actions';
    assertState((await request(null)).status===401, 'unsigned account cannot request status');
    const read = async account => {
      const result = await request(account);
      assertState(result.ok && result.headers.get('cache-control')==='no-store', 'status is private and uncached');
      return (await result.json()).documents;
    };
    const first = await read(caller);
    const terms = {kind:'terms',version:'fixture-v2',document_sha256:'b'.repeat(64)};
    const notice = {kind:'privacy_notice',version:'fixture-v1',document_sha256:'c'.repeat(64)};
    assert.deepEqual(first,[{...notice,recorded_at:null},{...terms,recorded_at:null}]);
    const acceptance = {...terms,action:'accept_terms'};
    const acknowledgement = {...notice,action:'acknowledge_privacy_notice'};
    assertState((await request(caller,{...acceptance,version:'fixture-v1',document_sha256:'a'.repeat(64)})).status===409,
      'superseded exact version does not acquire a receipt');
    assertState((await request(caller,{...acceptance,document_sha256:'d'.repeat(64)})).status===409,
      'changed bytes cannot acquire a receipt');
    assertState((await request(caller,{...notice,action:'accept_terms'})).status===400, 'notice cannot use the terms action');
    assertState((await request(caller,{...acceptance,user_id:peer.uid})).status===400, 'caller cannot name a different subject');

    step = 'confirm repeat is stable and remains private';
    const write = async input => {
      const result = await request(caller,input);
      assertState(result.ok, 'exact explicit action receives a confirmation');
      const value = await result.json();
      assertState(Number.isFinite(Date.parse(value.recorded_at)), 'database supplies receipt timestamp');
      return value;
    };
    const stamped = await write(acceptance);
    assert.deepEqual(stamped,await write(acceptance));
    assert.deepEqual(await read(caller),[{...notice,recorded_at:null},stamped]);
    const noted = await write(acknowledgement);
    assert.deepEqual(await read(caller),[noted,stamped]);
    assert.deepEqual(await read(peer),first);

    step = 'export only the authenticated account acknowledgements';
    const exportUrl = new URL('/account/export',endpoint).href;
    const readExport = async account => {
      const response = await get(exportUrl,{headers:{authorization:'Bearer '+account.token}});
      assertState(response.ok && response.headers.get('cache-control')==='no-store',
        'account export is private and uncached');
      return response.json();
    };
    const exported = await readExport(caller);
    assertState(exported.account.id===caller.uid,'export binds to caller');
    assert.deepEqual(exported.policy_receipts,[stamped,noted]);
    const peerExport = await readExport(peer);
    assertState(peerExport.account.id===peer.uid,'peer export binds to peer');
    assert.deepEqual(peerExport.policy_receipts,[]);

    step = 'audit once and revoke the synthetic caller session';
    const audit = await get(base+'/rest/v1/identity_audit_log?select=action&user_id=eq.'+caller.uid,
      {headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY}});
    assertState(audit.ok, 'disposable audit is available');
    const actions = (await audit.json()).map(row=>row.action).filter(x=>x.startsWith('identity_')).sort();
    assert.deepEqual(actions,['identity_privacy_notice_acknowledged','identity_terms_accepted']);
    const logout = await caller.flow.signOut('local');
    assertState(!logout.error && (await request(caller)).status===401 &&
      (await request(caller, acceptance)).status===401,'revoked caller cannot read or write');
    assert.deepEqual(await read(peer),first);
    console.log('PASS policy receipts: real Auth and PostgreSQL, caller isolation, exact version and digest, distinct actions, stable repeat, audit and revoked-session refusal');
  } catch (error) {
    console.error(`FAIL policy receipts at ${step}: ${error instanceof assert.AssertionError ? 'fixture assertion failed' : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if (api) await new Promise(resolve => api.close(resolve));
  }
}

async function qualifyApiExport() {
  let step = 'start disposable Identity API and create synthetic accounts';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const createAccount = async () => {
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const flow = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `export-${randomUUID()}@identity.invalid`;
      const signup = await flow.signUp(email,randomUUID()+'E3!');
      const uid = signup.data?.user?.id;
      assertState(!signup.error && uid,'synthetic signup succeeds');
      const mail = await localMail([email],'signup');
      const landing = await follow(mail.get(email));
      const confirmed = await flow.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      assertState(!confirmed.error && confirmed.data.session?.user.id===uid,'expected synthetic account confirmed');
      return {email,uid,token:confirmed.data.session.access_token};
    };
    const subject = await createAccount();
    const unrelated = await createAccount();
    const rest = (path,options={}) => get(base+'/rest/v1/'+path,{
      ...options, headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY,...options.headers},
    });
    const insert = async (table,body) => {
      const response = await rest(table,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      assertState(response.ok,'service role seeds only disposable fixtures');
    };
    step = 'check private preferences, opt-in defaults and allowed settings';
    const preferences = apiUrl+'/account/communication-preferences';
    const requestPreference = (account, body) => get(preferences, {
      headers: { authorization: 'Bearer '+account.token, ...(body === undefined ? {} : {'content-type':'application/json'}) },
      ...(body === undefined ? {} : { method: 'PATCH', body: JSON.stringify(body) }),
    });
    assertState((await get(preferences)).status === 401, 'an anonymous request cannot read preferences');
    const defaults = await requestPreference(subject);
    assertState(defaults.ok && defaults.headers.get('cache-control') === 'no-store' &&
      (await defaults.json()).optional_email_updates === false, 'a new account is not opted in');
    assertState((await requestPreference(subject,{ optional_email_updates:true, security_emails:false })).status === 400,
      'optional preferences cannot change required security emails');
    for (let i=0;i<2;i++) {
      const saved = await requestPreference(subject, { optional_email_updates:true });
      assertState(saved.ok && (await saved.json()).optional_email_updates === true, 'explicit preference is confirmed');
    }
    const independent = await requestPreference(unrelated);
    assertState(independent.ok && (await independent.json()).optional_email_updates === false,
      'a second account retains its own default');
    step = 'seed enough Identity memberships for multiple pages plus a separate account';
    const ownIds = Array.from({length:205},()=>randomUUID());
    const foreignId = randomUUID();
    await insert('identity_organisations',[...ownIds,foreignId].map(id=>({id,name:'Synthetic organisation'})));
    await insert('identity_memberships',[
      ...ownIds.map(organisation_id=>({organisation_id,user_id:subject.uid,role:'customer',status:'active'})),
      {organisation_id:foreignId,user_id:unrelated.uid,role:'staff',status:'active'},
    ]);
    await insert('identity_profiles',[
      {user_id:subject.uid,display_name:'Export Fixture Subject'},
      {user_id:unrelated.uid,display_name:'Unrelated Fixture Profile'},
    ]);
    step = 'export only the authenticated Identity data across pages';
    const endpoint = apiUrl+'/account/export';
    const missing = await get(endpoint);
    assertState(missing.status===401 && !missing.headers.has('content-disposition'),'unauthenticated export is denied');
    const result = await get(endpoint,{headers:{authorization:'Bearer '+subject.token}});
    assertState(result.ok && result.headers.get('content-disposition')==='attachment; filename="my-data.json"' &&
      result.headers.get('cache-control')==='no-store','export is delivered only as a no-store download');
    const data = await result.json();
    assertState(data.account?.id===subject.uid && data.account.email===subject.email &&
      data.profile?.display_name==='Export Fixture Subject','export returns only the authenticated account and profile');
    assertState(Array.isArray(data.memberships) && data.memberships.length===ownIds.length &&
      new Set(data.memberships.map(row=>row.organisation_id)).size===ownIds.length &&
      ownIds.every(id=>data.memberships.some(row=>row.organisation_id===id)) &&
      !data.memberships.some(row=>row.organisation_id===foreignId),'complete paginated memberships exclude the separate account');
    assertState(data.app && Object.keys(data.app).length===0 &&
      data.export_scope?.account_records==='identity' &&
      data.export_scope?.additional_records==='not_configured' &&
      data.export_scope?.product_coverage==='not_verified',
      'without a configured hook the response explicitly makes no product-owned export claim');
    step = 'confirm an installed fixture adapter does not certify complete product coverage';
    const {hooks} = await import('../../backend/dist/hooks.js');
    hooks.exportUserData = async uid => {
      assertState(uid===subject.uid,'the adapter is called only for the verified subject');
      return {fixture_subset:true};
    };
    try {
      const adapterExport = await get(apiUrl+'/account/export',{headers:{authorization:'Bearer '+subject.token}});
      const adapterBody = await adapterExport.json();
      assertState(adapterExport.ok && adapterBody.app?.fixture_subset===true &&
        adapterBody.export_scope?.additional_records==='from_configured_adapter' &&
        adapterBody.export_scope?.product_coverage==='not_verified',
        'the received adapter output is explicitly a subset, not a completeness guarantee');
    } finally { delete hooks.exportUserData; }
    assert.deepEqual(data.policy_receipts,[],'a new account has no fabricated legal receipt');
    assertState(data.communication_preferences?.optional_email_updates === true &&
      Object.keys(data.communication_preferences).length === 1, 'export includes only the caller’s optional preference');
    step = 'verify opt-out and one audit per actual preference transition';
    const off = await requestPreference(subject, { optional_email_updates:false });
    assertState(off.ok && (await off.json()).optional_email_updates === false, 'explicit opt-out is confirmed');
    const stored = await requestPreference(subject);
    assertState(stored.ok && (await stored.json()).optional_email_updates === false, 'reloaded preference is off');
    const changeAudit = await rest('identity_audit_log?select=user_id,action&action=in.(optional_email_updates_enabled,optional_email_updates_disabled)&order=id.asc');
    const transitions = await changeAudit.json();
    assertState(changeAudit.ok && transitions.length===2 && transitions.every(row=>row.user_id===subject.uid) &&
      transitions[0].action==='optional_email_updates_enabled' && transitions[1].action==='optional_email_updates_disabled',
      'repeating opt-in adds no audit; opt-in and opt-out record only their own account');
    console.log('PASS communication preferences: authenticated opt-in and opt-out, no peer data, no mandatory-security toggle, private export and scoped audit');

    step = 'check the successful export is audited';
    const audit = await rest('identity_audit_log?select=user_id&action=eq.data_exported');
    const entries = await audit.json();
    assertState(audit.ok && entries.length===2 && entries.every(row=>row.user_id===subject.uid),'both completed exports are attributed only to the verified subject');
    console.log('PASS Identity API export: 205 own memberships across pages, no unrelated account data, no-store attachment, truthful export scope, and an audit for each export');
  } catch (error) {
    console.error(`FAIL Identity API export at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if(api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyOwnerStepup() {
  let step = 'start disposable Identity API and make synthetic identities';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}/owner/ping`;
    const createFixtureAccount = async () => {
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const flow = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `stepup-${randomUUID()}@identity.invalid`;
      const password = randomUUID()+'E3!';
      const signup = await flow.signUp(email,password);
      const uid = signup.data?.user?.id;
      assertState(!signup.error && uid,'synthetic signup succeeds');
      const mail = await localMail([email],'signup');
      const landing = await follow(mail.get(email));
      const confirmed = await flow.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      assertState(!confirmed.error && confirmed.data.session?.user.id===uid,'expected synthetic account confirmed');
      return {uid,flow,provider,email,password,session:confirmed.data.session};
    };
    const owner = await createFixtureAccount();
    const ordinary = await createFixtureAccount();
    const makeOwner = await get(base+'/rest/v1/identity_global_roles',{
      method:'POST',headers:{
        authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY,
        'content-type':'application/json',
      },body:JSON.stringify({user_id:owner.uid,role:'owner'}),
    });
    assertState(makeOwner.ok,'sole synthetic owner role exists only in a disposable database');
    const ping = token => get(apiUrl, token ? {headers:{authorization:'Bearer '+token}} : {});
    step = 'confirm the owner route requires both a session and step-up';
    assertState((await ping()).status===401,'unauthenticated caller cannot use owner-only route');
    const initialOwner = await ping(owner.session.access_token);
    assertState(initialOwner.status===401 && (await initialOwner.json()).error==='mfa_required',
      'even a database owner cannot use the route with only AAL1');
    const stepUp = async account => {
      const factor = await account.flow.mfa.enrollTotp('Synthetic fixture authenticator');
      assertState(!factor.error && factor.data?.type==='totp','provider returns test-only enrollment');
      const totp = fixtureAuthenticatorCode(factor.data.totp.secret, Math.floor(Date.now()/30_000));
      const stepped = await account.flow.mfa.verifyTotp(factor.data.id,totp);
      assertState(!stepped.error,'provider verifies synthetic TOTP');
      const {data,error} = await account.flow.getSession();
      assertState(!error && data.session?.user.id===account.uid,'fresh session stays bound to the correct account');
      return data.session.access_token;
    };
    step = 'use a genuine fresh TOTP session for the owner';
    const ownerToken = await stepUp(owner);
    const accepted = await ping(ownerToken);
    assertState(accepted.ok && (await accepted.json()).ok===true,'owner with fresh provider-verified TOTP can use the owner route');
    step = 'verify genuine TOTP does not grant owner privileges to a customer';
    const ordinaryToken = await stepUp(ordinary);
    if (process.env.LOCAL_API_OWNER_REPLACEMENT === 'true') {
      step = 'verify the dual-authorized owner replacement against running disposable Auth';
      const { qualifyOwnerReplacement } = await import('../../backend/scripts/qualify-owner-factor-replacement.mjs');
      const additionalClient = createClient(base,'synthetic-local-publishable-key',{
        auth:{detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      await qualifyOwnerReplacement({ owner, ownerToken, ordinaryToken, additionalClient,
        ordinaryAccountUrl: new URL('/me', apiUrl).href, ping, fixtureAuthenticatorCode });
      return;
    }
    if (process.env.LOCAL_API_SUPPORT_VIEW === 'true') {
      step = 'require explicit customer consent and return only two booleans to fresh owner';
      const root = new URL(apiUrl).origin;
      const submit = (token,path,method,body) => get(root+path,{
        method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},
        ...(body ? {body:JSON.stringify(body)} : {}),
      });
      const path = '/account/support-view';
      const consent = {confirmation:'ALLOW_READ_ONLY_SUPPORT'};
      const open = () => submit(ordinaryToken,path,'POST',consent);
      const read = (token,grant_id) => submit(token,'/owner/support-view/read','POST',{grant_id});
      assertState((await submit(ordinaryToken,path,'POST',{confirmation:'wrong'})).status===400,
        'grant needs the explicit confirmation');
      const ready = await open();
      const grant = await ready.json();
      assertState(ready.status===201 && /^[0-9a-f-]{36}$/.test(grant.grant_id) &&
        Object.keys(grant).sort().join(',')==='expires_at,grant_id','customer receives only a limited lookup handle');
      const repeat = await open();
      assertState(repeat.status===201 && (await repeat.json()).grant_id===grant.grant_id,
        'repeating within the original session does not extend consent');
      assertState((await read(owner.session.access_token,grant.grant_id)).status===401,'owner without fresh MFA is denied');
      assertState((await read(ordinaryToken,grant.grant_id)).status===403,'customer with MFA is not a support owner');
      const view = await read(ownerToken,grant.grant_id);
      assertState(view.ok && view.headers.get('cache-control')==='no-store','owner receives uncached read-only state');
      assert.deepEqual(await view.json(),{email_verified:true,authenticator_configured:true});
      const runOperator = sql => promisify(execFile)(process.env.LOCAL_EVIDENCE_PSQL,[
        '-XwAtq','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','38432','-U','postgres','-d','postgres','-c',sql,
      ], {cwd:process.cwd(),env:{HOME:process.cwd(),PGPASSWORD:readFileSync('pg-password','utf8').trim(),
        PGOPTIONS:'-c statement_timeout=3000',PGCONNECT_TIMEOUT:'3'},timeout:4000,maxBuffer:4096});
      await runOperator(`create function public.fixture_support_audit_deny() returns trigger language plpgsql
        as $fixture$begin if new.action='support_view_read' then raise exception 'synthetic audit unavailable'; end if;
        return new; end;$fixture$;
        create trigger fixture_support_audit_deny before insert on public.identity_audit_log
          for each row execute function public.fixture_support_audit_deny();`);
      try {
        const blocked = await read(ownerToken,grant.grant_id);
        assertState(blocked.status===503,'audit outage withholds the support view');
        assert.deepEqual(await blocked.json(),{error:'support_view_unavailable'});
      } finally {
        await runOperator('drop trigger fixture_support_audit_deny on public.identity_audit_log; drop function public.fixture_support_audit_deny();');
      }
      const peer = await createFixtureAccount();
      assertState((await submit(peer.session.access_token,path,'DELETE')).status===204,'peer can only revoke own request');
      assertState((await read(ownerToken,grant.grant_id)).ok,'peer revocation cannot change another consent');
      assertState((await submit(ordinaryToken,path,'DELETE')).status===204 &&
        (await read(ownerToken,grant.grant_id)).status===404,'customer revoke removes owner access immediately');

      step = 'invalidate support views on expiry and customer sign-out';
      const reissued = await open();
      const expiring = await reissued.json();
      assertState(reissued.status===201 && /^[0-9a-f-]{36}$/.test(expiring.grant_id),'a fresh grant is synthetic');
      await runOperator(`update public.identity_customer_support_views set created_at=now()-interval '20 minutes',
        expires_at=now()-interval '10 minutes' where grant_id='${expiring.grant_id}'::uuid;`);
      assertState((await read(ownerToken,expiring.grant_id)).status===404,'expired reference cannot be read');
      const permission = await runOperator("select has_function_privilege('service_role','public.identity_purge_expired_support_views(integer)','execute')");
      assertState(permission.stdout.trim()==='f','support housekeeping is not a runtime permission');
      const peerSession = JSON.parse(Buffer.from(peer.session.access_token.split('.')[1],'base64url')).session_id;
      assertState(/^[0-9a-f-]{36}$/.test(peerSession) && /^[0-9a-f-]{36}$/.test(peer.uid),'second cleanup row uses synthetic IDs');
      await runOperator(`insert into public.identity_customer_support_views(customer_id,customer_session,created_at,expires_at)
        values ('${peer.uid}'::uuid,'${peerSession}'::uuid,now()-interval '20 minutes',now()-interval '10 minutes');`);
      const pruned = await runOperator('select public.identity_purge_expired_support_views(1)');
      const remaining = await runOperator('select count(*) from public.identity_customer_support_views;');
      assertState(pruned.stdout.trim()==='1' && remaining.stdout.trim()==='1','one-row limit is enforced with two expired references');
      const nextBatch = await runOperator('select public.identity_purge_expired_support_views(1)');
      assertState(nextBatch.stdout.trim()==='1','a later bounded batch removes the other stale reference');
      const last = await open();
      const fresh = await last.json();
      assertState(last.status===201 && fresh.grant_id!==expiring.grant_id,'new eligible consent gets a different reference');
      const current = await runOperator('select public.identity_purge_expired_support_views(1)');
      assertState(current.stdout.trim()==='0','bounded housekeeping keeps live consent');
      assertState(!(await ordinary.flow.signOut('local')).error,'customer signs out of the original session');
      assertState((await read(ownerToken,fresh.grant_id)).status===404,'customer sign-out removes support consent');
      const audit = await get(base+"/rest/v1/identity_audit_log?select=action,user_id,subject_user_id&action=in.(support_view_opened,support_view_read,support_view_revoked)",{
        headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
      });
      const entries = await audit.json();
      assertState(audit.ok && entries.length===6 &&
        entries.filter(e=>e.action==='support_view_opened' && e.user_id===ordinary.uid).length===3 &&
        entries.filter(e=>e.action==='support_view_read' && e.user_id===owner.uid && e.subject_user_id===ordinary.uid).length===2 &&
        entries.filter(e=>e.action==='support_view_revoked' && e.user_id===ordinary.uid).length===1,
        'audit records consent, real reads and customer revocation without storing the grant handle');
      console.log('PASS customer-consented support: fresh owner MFA, fixed read-only state, explicit revocation, expiry, sign-out and scoped audit');
      return;
    }
    const denied = await ping(ordinaryToken);
    assertState(denied.status===403 && (await denied.json()).error==='forbidden','fresh MFA alone does not change role');
    console.log('PASS Identity API owner guard: no bearer or AAL1 denied, fresh verified TOTP admits only the synthetic database owner');
    if (process.env.LOCAL_API_PRIVILEGED_NETWORKS === 'true') {
      step = 'require the allowlisted source as well as the same verified owner proof';
      const headers = {authorization:'Bearer '+ownerToken,'x-forwarded-for':'192.0.2.23'};
      const outside = await get(apiUrl,{headers});
      const outsideBody = await outside.json();
      assertState(outside.status===403 && Object.keys(outsideBody).join()==='error'
        && outsideBody.error==='privileged_network_required','the same verified owner is denied outside the fixture network');
      const restored = await ping(ownerToken);
      assertState(restored.ok && (await restored.json()).ok===true,'the same owner remains eligible from the allowed loopback source');
      const customerRoute = await get(new URL('/me',apiUrl),{headers});
      const profile = await customerRoute.json();
      assertState(customerRoute.ok && profile.id===owner.uid,'ordinary account access is unchanged');
      console.log('PASS disposable privileged network: actual verified owner, outside-source denial, permitted loopback, ordinary account unaffected');
    }
    if (process.env.LOCAL_API_OWNER_WAITLIST === 'true') {
      step = 'open only the dedicated disposable database gates';
      const psql = process.env.LOCAL_WAITLIST_PSQL;
      await promisify(execFile)(psql, [
        '-XwAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','38432','-U','postgres','-d','postgres','-c',
        'BEGIN; INSERT INTO public.identity_signup_admission_policy(required) VALUES (true); INSERT INTO public.identity_signup_waitlist_policy(enabled) VALUES (true); COMMIT;',
      ], {cwd:process.cwd(), env:{HOME:process.cwd(), PGPASSWORD:readFileSync('pg-password','utf8').trim(),
        PGOPTIONS:'-c statement_timeout=3000',PGCONNECT_TIMEOUT:'3'},timeout:4000,maxBuffer:4096});
      const address = `waitlist-${randomUUID()}@identity.invalid`;
      const otherAddress = `waitlist-${randomUUID()}@identity.invalid`;
      const password = randomUUID()+'A8!';
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const visitor = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const root = new URL(apiUrl).origin;
      const headers = token => ({'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})});
      const list = token => get(root+'/owner/signup-waitlist',{headers:headers(token)});
      const decide = (token,id,decision) => get(root+'/owner/signup-waitlist/'+id+'/decision',{
        method:'POST',headers:headers(token),body:JSON.stringify({decision,confirmation:decision==='approve'?'APPROVE_24_HOURS':'DECLINE'}),
      });
      step = 'submit two neutral waitlist requests without creating or emailing accounts';
      for (const email of [address,otherAddress]) {
        const queued=await get(root+'/auth/waitlist',{
          method:'POST',headers:headers(),body:JSON.stringify({email,request_invite_contact:true}),
        });
        assertState(queued.status===202 && Object.keys(await queued.json()).length===1,'waitlist returns a neutral receipt');
      }
      const inboxHas = async () => {
        const box=await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
        return (box.messages??[]).some(message=>[address,otherAddress].includes(message.To?.[0]?.Address));
      };
      assertState(!await inboxHas(),'no waitlist email was delivered');
      assertState((await visitor.signUp(address,password)).error,'waitlist registration alone cannot pass provider admission');
      assertState((await list(ordinaryToken)).status===403,'ordinary MFA cannot view the queue');
      step = 'exercise exact owner approval, decline and one-time audit';
      const inbox = await list(ownerToken);
      const rows = (await inbox.json()).requests;
      assertState(inbox.ok && rows?.length===2,'only fresh owner receives two pending contacts');
      const first = rows.find(row=>row.email===address)?.request_id;
      const second = rows.find(row=>row.email===otherAddress)?.request_id;
      assertState(first && second && first!==second,'review records have distinct opaque IDs');
      assertState((await decide(owner.session.access_token,first,'approve')).status===401,'owner without current TOTP cannot decide');
      assertState((await decide(ordinaryToken,first,'approve')).status===403,'customer MFA cannot decide');
      const approved = await decide(ownerToken,first,'approve');
      const declined = await decide(ownerToken,second,'decline');
      assertState(approved.ok && (await approved.json()).decision==='approved' && declined.ok &&
        (await declined.json()).decision==='declined','exact decisions committed');
      assertState((await decide(ownerToken,first,'approve')).status===409,'the same approval is never repeated');
      assertState(!(await (await list(ownerToken)).json()).requests?.length,'reviewed rows leave the pending queue');
      assertState(!await inboxHas(),'decisions did not send email');
      const audit = await get(base+'/rest/v1/identity_audit_log?select=action,user_id&action=in.(signup_waitlist_approved,signup_waitlist_declined)',{
        headers:headers(process.env.LOCAL_PGRST_SERVICE_KEY),
      });
      const entries=await audit.json();
      assertState(audit.ok && entries.length===2 && entries.every(row=>row.user_id===owner.uid) &&
        new Set(entries.map(row=>row.action)).size===2,'both decisions were attributed once');
      step = 'verify exact approved signup still requires provider email confirmation';
      assertState((await visitor.signUp(otherAddress,password)).error,'declined address is not admitted');
      const admitted=await visitor.signUp(address,password);
      assertState(!admitted.error && admitted.data.user?.id && !admitted.data.session,'approval permits only an unverified signup');
      const landing=await follow((await localMail([address],'signup')).get(address));
      const confirmed=await visitor.exchangeCallbackCode(landing.searchParams.get('code')??'');
      assertState(!confirmed.error && confirmed.data.session?.user.id===admitted.data.user.id,'provider confirms only the same separately verified account');
      console.log('PASS owner waitlist end to end: neutral intake, separate fresh TOTP, exact one-time decisions and audit, provider-controlled email verification');
    }
    if (process.env.LOCAL_API_OWNER_SUSPENSION === 'true') {
      step = 'create one separate synthetic customer and exercise owner suspension';
      const customer = await createFixtureAccount();
      const root = new URL(apiUrl).origin;
      const authHeaders = token => ({authorization:'Bearer '+token,'content-type':'application/json'});
      const path = root+'/owner/customers/'+customer.uid+'/suspension';
      const action = (token,body) => get(path,{
        method:body?'POST':'GET',headers:authHeaders(token),...(body?{body:JSON.stringify(body)}:{}),
      });
      const suspend={action:'suspend',confirmation:'SUSPEND_CUSTOMER'};
      assertState((await action(owner.session.access_token,suspend)).status===401,'unstepped owner cannot suspend');
      assertState((await action(ordinaryToken,suspend)).status===403,'unrelated MFA account cannot suspend');
      const suspended=await action(ownerToken,suspend);
      const held=await suspended.json();
      assertState(suspended.ok && held.state==='suspended' && typeof held.suspension_id==='string',
        'authorized owner received a confirmed hold identifier');
      const inspection=await action(ownerToken);
      assertState(inspection.ok && JSON.stringify(await inspection.json())===JSON.stringify(held),
        'read-only inspection reports the exact held generation');

      const old=customer.session;
      const profile = token => get(root+'/me',{headers:authHeaders(token)});
      const refresh = token => get(root+'/auth/refresh',{method:'POST',
        headers:{'content-type':'application/json'},body:JSON.stringify({refresh_token:token})});
      const login = () => get(root+'/auth/login',{method:'POST',
        headers:{'content-type':'application/json'},body:JSON.stringify({email:customer.email,password:customer.password})});
      step = 'verify authenticated provider blocks the held customer but preserves a separate account';
      assertState((await profile(old.access_token)).status===401,'old bearer cannot reach the protected account');
      assertState((await refresh(old.refresh_token)).status===401,'old refresh is denied while held');
      assertState((await login()).status===401,'password login is denied while held');
      assertState((await profile(ordinaryToken)).ok,'separate synthetic account remains active');

      step = 'restore the exact generation and require a newly authenticated session';
      const restore={action:'restore',confirmation:'RESTORE_CUSTOMER',suspension_id:held.suspension_id};
      assertState((await action(ownerToken,{...restore,suspension_id:randomUUID()})).status===409,'wrong hold ID does not restore');
      const restored=await action(ownerToken,restore);
      assertState(restored.ok && (await restored.json()).state==='restored','specific hold was restored');
      assertState((await profile(old.access_token)).status===401,'restoration did not revive the old bearer');
      assertState((await refresh(old.refresh_token)).status===401,'restoration did not revive the old refresh token');
      const fresh=await login();
      const pair=await fresh.json();
      assertState(fresh.ok && typeof pair.access_token==='string' && pair.access_token!==old.access_token,
        'fresh password sign-in obtains a new provider session');
      const recovered=await profile(pair.access_token);
      assertState(recovered.ok && (await recovered.json()).id===customer.uid,'fresh session still belongs to the exact same customer');

      step = 'check commits were attributed without including customer contact';
      const audit=await get(base+'/rest/v1/identity_audit_log?select=action,user_id,subject_user_id&action=in.(customer_suspended,customer_reactivated,customer_suspension_inspected)',{
        headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
      });
      const entries=await audit.json();
      assertState(audit.ok && entries.length===3 &&
        entries.every(row=>row.user_id===owner.uid && row.subject_user_id===customer.uid) &&
        new Set(entries.map(row=>row.action)).size===3,'all three distinct operations were audited against the exact customer');
      console.log('PASS owner customer suspension: genuine fresh owner MFA, audited hold and restore, old credentials remain revoked, unrelated account unaffected');
    }
    if (process.env.LOCAL_API_OWNER_LOOKUP === 'true') {
      step = 'verify exact lookup is restricted to the provider-authenticated owner';
      const target = await createFixtureAccount();
      const lookup = (token, selector) => get(apiUrl.replace(/\/ping$/, '/customers/lookup'), {
        method:'POST', headers:{authorization:'Bearer '+token,'content-type':'application/json'},
        body:JSON.stringify(selector),
      });
      assertState((await lookup(owner.session.access_token,{customer_id:target.uid})).status===401,
        'owner lookup requires provider step-up');
      assertState((await lookup(ordinaryToken,{customer_id:target.uid})).status===403,
        'even fulfilled customer MFA does not confer lookup authority');

      step = 'confirm only the exact synthetic customer ID is released';
      for (const selector of [{email:target.email},{customer_id:target.uid}]) {
        const response = await lookup(ownerToken,selector);
        const result = await response.json();
        assertState(response.ok && response.headers.get('cache-control')==='no-store' &&
          Object.keys(result).length===1 && result.customer_id===target.uid,
          'the owner receives only the exact synthetic customer ID');
      }
      assertState((await lookup(ownerToken,{customer_id:owner.uid})).status===404,
        'the owner is not returned as a customer');

      step = 'confirm committed lookup events contain no selector';
      const auditResponse = await get(base+'/rest/v1/identity_audit_log?select=action,user_id,subject_user_id&action=in.(customer_lookup_confirmed,customer_lookup_not_confirmed)',{
        headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
      });
      const audit = await auditResponse.json();
      assertState(auditResponse.ok && Array.isArray(audit) && audit.length===3 &&
        audit.every(row=>row.user_id===owner.uid) &&
        audit.filter(row=>row.action==='customer_lookup_confirmed' && row.subject_user_id===target.uid).length===2 &&
        audit.filter(row=>row.action==='customer_lookup_not_confirmed' && row.subject_user_id===null).length===1,
        'two exact matches and one neutral miss are attributed without recording the search input');
      console.log('PASS owner customer lookup: real Auth MFA and role, exact-only UUID responses, and committed lookup audit');
    }
    if (process.env.LOCAL_API_ASSISTED === 'true') {
      step = 'start an owner-authorized recovery for a synthetic customer';
      const target = await createFixtureAccount();
      const expectAssistedNoticeCount = async (count, excluded = [], quiet = true) => {
        if (notificationAssertions) await expectSecurityNotices('security-password-changed',
          target.email, count, [target.password, ...excluded], quiet);
      };
      const assistedPath = '/reset/assisted';
      const recover = (token,uid) => get(apiUrl.replace(/\/ping$/, '/customers/'+uid+'/password-recovery'),{
        method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:'{}',
      });
      assertState((await recover(owner.session.access_token,target.uid)).status===401,'assisted email requires owner step-up');
      assertState((await recover(ordinaryToken,target.uid)).status===403,'customer cannot authorize assisted email');
      assertState((await recover(ownerToken,owner.uid)).status===404,'owner recovery is not eligible for assisted customer email');
      assertState((await recover(ownerToken,target.uid)).status===202,'owner with current TOTP can request an assisted email');
      await expectAssistedNoticeCount(0);
      const prior = await target.provider.auth.refreshSession(target.session);
      assertState(!prior.error && prior.data.session?.user.id===target.uid,'authorization alone does not end the customer’s existing session');

      step = 'find only the verified recipient’s synthetic email';
      let link;
      for (let i=0;i<30 && !link;i++) {
        const list = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
        for (const msg of list.messages ?? []) {
          const mail = await (await get('http://127.0.0.1:38025/api/v1/message/'+encodeURIComponent(msg.ID))).json();
          for (const match of (mail.HTML??'').matchAll(/href="([^"]+)"/g)) {
            const candidate = new URL(match[1].replaceAll('&amp;','&'));
            if (candidate.origin!==base || candidate.pathname!==assistedPath) continue;
            assertState(msg.To?.length===1 && msg.To[0].Address===target.email &&
              !candidate.username && !candidate.password && !candidate.search,'assisted link goes only to the verified recipient with no query credential');
            const parsed = readRecoveryCallback(candidate);
            assertState(parsed?.token && parsed.cleanPath===assistedPath,'Identity recognizes the fragment-only recovery callback');
            link = candidate;
          }
        }
        if (!link) await sleep(200);
      }
      assertState(link,'the synthetic recipient received the assisted recovery email');

      step = 'check a passive page view and complete recovery as the customer';
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const flow = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      assertState((await get(link,{redirect:'error'})).ok && !(await flow.getSession()).data.session,
        'a passive HTTP visit alone does not create a recovery session');
      const credential = readRecoveryCallback(link).token;
      const verified = await flow.verifyEmailLink(credential,'recovery');
      assertState(!verified.error && verified.data.session?.user.id===target.uid,'explicit redemption opens only the customer recovery session');
      const operation = createPasswordRecovery(provider,verified.data.session);
      const newPassword = randomUUID()+'L8!';
      const privateValues = [credential, newPassword, verified.data.session.access_token,
        verified.data.session.refresh_token];
      await expectAssistedNoticeCount(0, privateValues);
      await operation.updatePassword(newPassword,newPassword);
      await operation.revokeSessions();
      if (notificationAssertions) {
        await expectAssistedNoticeCount(1, privateValues, false);
        const previousRefresh = await target.provider.auth.refreshSession(prior.data.session);
        assertState(previousRefresh.error && !previousRefresh.data.session,
          'the prior customer session cannot refresh after the completed reset');
        await expectAssistedNoticeCount(1, privateValues);
        console.log('PASS assisted password-reset notice: only completed customer reset sends one safe notice, and prior customer refresh is denied');
      }
      const rejectedOld = await target.flow.signIn(target.email,target.password);
      const acceptedNew = await target.flow.signIn(target.email,newPassword);
      assertState(rejectedOld.error && !rejectedOld.data.session && !acceptedNew.error &&
        acceptedNew.data.session?.user.id===target.uid,'only the replacement password signs in for that same customer');
      assertState((await ping(ownerToken)).ok,'the synthetic owner remains signed in');

      step = 'verify the exact actor and subject recorded for authorization';
      const recorded = await get(base+'/rest/v1/identity_audit_log?select=user_id,subject_user_id&action=eq.customer_password_recovery_authorized',{
        headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
      });
      const audit = await recorded.json();
      assertState(recorded.ok && audit.length===1 && audit[0].user_id===owner.uid &&
        audit[0].subject_user_id===target.uid,'one audit event names the owner and intended customer');
      console.log('PASS owner-assisted customer email: fresh owner MFA, verified inbox only, passive GET preserves redemption, same customer resets password, one authorization audit');
    }
    if (process.env.LOCAL_API_OWNER_REVOKE === 'true') {
      step = 'create customer sessions and a separate control account';
      const customer = await createFixtureAccount();
      const secondProvider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const second = await secondProvider.auth.signInWithPassword({email:customer.email,password:customer.password});
      assertState(!second.error && second.data.user?.id===customer.uid &&
        second.data.session?.refresh_token,'second active session belongs to the target customer');

      step = 'enforce owner and fresh MFA for customer-session revocation';
      const revoke = (token,uid) => get(apiUrl.replace(/\/ping$/, '/customers/'+uid+'/sessions'),{
        method:'DELETE',headers:{authorization:'Bearer '+token},
      });
      assertState((await revoke(owner.session.access_token,customer.uid)).status===401,
        'the owner still requires step-up for revocation');
      assertState((await revoke(ordinaryToken,customer.uid)).status===403,
        'a customer at AAL2 cannot revoke another customer');
      assertState((await revoke(ownerToken,owner.uid)).status===404,
        'the customer operation cannot revoke the owner');
      assertState((await revoke(ownerToken,customer.uid)).status===204,'the stepped-up owner can revoke this customer’s sessions');

      step = 'verify provider session revocation and the audit subject';
      for (const [provider, session] of [[customer.provider,customer.session],[secondProvider,second.data.session]]) {
        const refreshed = await provider.auth.refreshSession(session);
        assertState(refreshed.error && !refreshed.data.session,'each target session can no longer refresh');
      }
      const unaffected = await ordinary.flow.getSession();
      const valid = await ordinary.provider.auth.refreshSession(unaffected.data.session);
      assertState(!valid.error && valid.data.session?.user.id===ordinary.uid,
        'a separate customer can still refresh');
      assertState((await ping(ownerToken)).ok,'the owner session is unaffected');
      const recorded = await get(base+'/rest/v1/identity_audit_log?select=user_id,subject_user_id&action=eq.customer_sessions_revoked',{
        headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
      });
      const audit = await recorded.json();
      assertState(recorded.ok && audit.length===1 && audit[0].user_id===owner.uid &&
        audit[0].subject_user_id===customer.uid,'one audit event identifies the authorized owner and exact customer');
      console.log('PASS owner customer-session revocation: genuine step-up, both target sessions ended, other customer and owner preserved, one audit event');
    }
  } catch (error) {
    console.error(`FAIL owner step-up at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if(api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyApiTenant() {
  let step = 'start disposable Identity API';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const createAccount = async () => {
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const flow = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `tenant-${randomUUID()}@identity.invalid`;
      const signup = await flow.signUp(email,randomUUID()+'T9!');
      const uid = signup.data?.user?.id;
      assertState(!signup.error && uid,'synthetic tenant signup succeeds');
      const mail = await localMail([email],'signup');
      const landing = await follow(mail.get(email));
      const confirmed = await flow.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      assertState(!confirmed.error && confirmed.data.session?.user.id===uid,'expected synthetic tenant account confirmed');
      return {email,uid,token:confirmed.data.session.access_token,flow};
    };
    const call = (account,path,method='GET',body) => get(apiUrl+path,{
      method,
      headers:{
        ...(account ? {authorization:'Bearer '+account.token} : {}),
        ...(body === undefined ? {} : {'content-type':'application/json'}),
      },
      body:body === undefined ? undefined : JSON.stringify(body),
    });
    const createOrg = async (account,name) => {
      const response = await call(account,'/v1/organisations','POST',{name});
      assertState(response.status===201,'organisation created through Identity');
      const result = await response.json();
      assertState(result.role==='owner' && result.organisation?.id && result.organisation.name===name,'creator gets own owner membership');
      return result.organisation.id;
    };

    const owner = await createAccount();
    const invitee = await createAccount();
    const independent = await createAccount();
    step = 'scope organisation discovery to each temporary owner';
    const first = await createOrg(owner,'Fixture North');
    const second = await createOrg(independent,'Fixture South');
    const team = '/v1/organisations/'+first;
    const invites = team+'/invitations';
    const members = team+'/members';
    const accept = '/v1/invitations/accept';
    if (process.env.LOCAL_API_DOMAIN_JOIN === 'true') {
      step = 'request verified exact-domain joining without exposing or granting membership';
      const intake = '/v1/domain-join-requests';
      const request = (account,body) => call(account,intake,'POST',body);
      const runSql = async (sql) => (await promisify(execFile)(process.env.LOCAL_EVIDENCE_PSQL,[
        '-XwAtq','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','38432',
        '-U','postgres','-d','postgres','-c',sql,
      ],{cwd:process.cwd(),env:{HOME:process.cwd(),PGPASSWORD:readFileSync('pg-password','utf8').trim(),
        PGOPTIONS:'-c statement_timeout=3000',PGCONNECT_TIMEOUT:'3'},timeout:4000,maxBuffer:4096})).stdout.trim();
      assertState(/^[0-9a-f-]{36}$/.test(first) && /^[0-9a-f-]{36}$/.test(invitee.uid),'synthetic UUIDs only');
      const receipts = [];
      const receive = async (account) => {
        const answer = await request(account,{});
        assertState(answer.status===202,'request receives a neutral receipt');
        receipts.push(await answer.text());
      };
      assertState((await request(null,{})).status===401,'no bearer cannot request joining');
      assertState((await request(invitee,{organisation_id:first})).status===400,'request cannot choose a tenant');
      await receive(invitee);
      const seedDomain = (domain) => runSql(
        `insert into public.identity_organisation_join_domains(organisation_id,domain,verification_sha256,verified_at,expires_at)
        values ('${first}'::uuid,'${domain}',repeat('a',64),now()-interval '1 hour',now()+interval '1 hour');`);
      await seedDomain('sub.identity.invalid');
      await receive(invitee);
      assertState(await runSql('select count(*) from public.identity_organisation_join_requests')==='0','no record for missing or different domain');
      await seedDomain('identity.invalid');
      await receive(owner);
      await receive(invitee);
      await receive(invitee);
      assertState(receipts.every(receipt=>receipt===receipts[0]),'all recognized requests share one neutral receipt');
      const exact = await runSql(`select (count(*)=1 and bool_and(organisation_id='${first}'::uuid and user_id='${invitee.uid}'::uuid))
        from public.identity_organisation_join_requests;`);
      assertState(exact==='t','one request for only the matching account and organisation');
      const visible = await call(invitee,team);
      assertState(visible.status===404,'pending request grants no tenant access');
      const audit = await runSql("select count(*) from public.identity_audit_log where action='organisation_domain_join_requested'");
      assertState(audit==='1','duplicate requests do not multiply audit events');
      const runtimeTable = await get(base+'/rest/v1/identity_organisation_join_domains?select=id',{
        headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
      });
      assertState(!runtimeTable.ok,'service API cannot inspect or claim domains');
      console.log('PASS verified-domain intake: exact match, neutral receipt, idempotence and no tenant membership');

      step = 'review pending requests as the actual tenant owner with fresh provider TOTP';
      const page = team+'/domain-join-requests';
      assertState((await call(owner,page)).status===401,'tenant owner needs fresh MFA');
      const elevate = async account => {
        const factor = await account.flow.mfa.enrollTotp('Synthetic domain review');
        assertState(!factor.error && factor.data?.type === 'totp','provider enrolls synthetic authenticator');
        const totp = fixtureAuthenticatorCode(factor.data.totp.secret,Math.floor(Date.now()/30_000));
        assertState(!(await account.flow.mfa.verifyTotp(factor.data.id,totp)).error,'provider verifies synthetic owner proof');
        const session = (await account.flow.getSession()).data.session;
        assertState(session?.user.id===account.uid,'proof is bound to the intended account');
        return {...account,token:session.access_token};
      };
      const wrongOwner = await elevate(independent);
      assertState((await call(wrongOwner,page)).status===404,'another organisation owner cannot see this queue');
      const steppedOwner = await elevate(owner);
      const visiblePage = await call(steppedOwner,page+'?limit=1');
      const mine = await visiblePage.json();
      assertState(visiblePage.ok && mine.requests.length===1 && mine.requests[0].email===invitee.email &&
        typeof mine.next==='string' && !Object.hasOwn(mine.requests[0],'verification_sha256'),
        'authorized owner can review only the pending verified contact, not proof material');
      const nextPage = await call(steppedOwner,page+'?after='+encodeURIComponent(mine.next));
      assertState(nextPage.ok && (await nextPage.json()).requests.length===0,'cursor excludes the returned request');
      await runSql("update public.identity_organisation_join_domains set verified_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' where domain='identity.invalid';");
      const expired = await call(steppedOwner,page);
      assertState(expired.ok && (await expired.json()).requests.length===0,'expired domain evidence hides requests');
      const audits = await runSql(`select count(*) from public.identity_audit_log
        where action='organisation_domain_join_queue_viewed' and user_id='${owner.uid}'::uuid`);
      assertState(audits==='3','only the authorized owner reads three audited pages');
      assertState((await call(invitee,team)).status===404,'owner review never creates membership');

      step = 'renew domain evidence without reviving previous requests or weakening retention';
      await runSql("update public.identity_organisation_join_domains set verified_at=now(),expires_at=now()+interval '1 hour',verification_sha256=repeat('b',64) where domain='identity.invalid';");
      const renewed = await call(steppedOwner,page);
      assertState(renewed.ok && (await renewed.json()).requests.length===0,
        'renewal does not revive a prior request');
      const purgePermission = await runSql("select has_function_privilege('service_role','public.identity_purge_expired_domain_join_requests(integer)','execute')");
      assertState(purgePermission==='f','application service cannot purge');
      assertState(/^[0-9a-f-]{36}$/.test(independent.uid),'second cleanup control is a synthetic UUID');
      await runSql(`insert into public.identity_organisation_join_requests
        (organisation_id,domain_id,user_id,expires_at,approval_verified_at,approval_evidence_digest)
        select organisation_id,id,'${independent.uid}'::uuid,now()-interval '1 minute',verified_at,verification_sha256
        from public.identity_organisation_join_domains where domain='identity.invalid';`);
      const pruned = await runSql('select public.identity_purge_expired_domain_join_requests(1)');
      assertState(pruned==='1' && await runSql('select count(*) from public.identity_organisation_join_requests')==='1',
        'purge is bounded with two eligible synthetic rows');
      assertState(await runSql('select public.identity_purge_expired_domain_join_requests(1)')==='1',
        'a later operator batch can prune the second eligible row');
      await receive(invitee);
      await receive(invitee);
      const current = await call(steppedOwner,page);
      const freshPage = await current.json();
      assertState(current.ok && freshPage.requests.length===1 &&
        freshPage.requests[0].request_id!==mine.requests[0].request_id &&
        freshPage.requests[0].email===mine.requests[0].email,'a new request binds to current evidence');
      assertState(await runSql('select public.identity_purge_expired_domain_join_requests(1)')==='0',
        'operator purge keeps active evidence requests');
      console.log('PASS domain request lifetime: no revival on renewal, fresh request and operator-only bounded cleanup');

      const explicit = await call(steppedOwner,invites,'POST',{email:mine.requests[0].email,role:'customer'});
      const invitation = await explicit.json();
      assertState(explicit.status===201 && typeof invitation.token==='string',
        'the owner can separately issue a normal verified-recipient invitation');
      const grant = await call(invitee,accept,'POST',{token:invitation.token});
      assertState(grant.ok && (await grant.json()).organisation_id===first,'the intended recipient must accept explicitly');
      const membership = await call(invitee,team);
      assertState(membership.ok && (await membership.json()).role==='customer','only acceptance grants the chosen customer role');
      console.log('PASS domain join review: provider MFA, owner isolation, paging, expired evidence hidden, audit and separate invitation');
      return;
    }
    const list = await call(independent,'/v1/organisations');
    const listed = (await list.json()).organisations;
    assertState(list.ok && listed.length===1 && listed[0].id===second,'the independent owner sees only their organisation');
    for (const path of [team,members,invites]) {
      const denied = await call(independent,path);
      assertState(denied.status===404 && (await denied.json()).error==='not_found','another organisation exposes no data');
    }
    assertState((await call(null,members)).status===401,'anonymous membership lookup denied');

    step = 'issue and accept an invitation for the verified recipient';
    const issue = async (email,role) => {
      const response = await call(owner,invites,'POST',{email,role});
      assertState(response.status===201,'tenant owner can issue invitation');
      const issued = await response.json();
      assertState(issued.id && typeof issued.token==='string' && Number.isFinite(Date.parse(issued.expiresAt)),'owner receives a bounded invitation');
      return issued;
    };
    const invitation = await issue(invitee.email,'staff');
    const displayed = await call(owner,invites);
    const rows = (await displayed.json()).invitations;
    assertState(displayed.ok && rows.length===1 && rows[0].id===invitation.id &&
      rows[0].recipient_email===invitee.email && rows[0].role==='staff' &&
      !Object.hasOwn(rows[0],'token') && !Object.hasOwn(rows[0],'token_digest'),'list returns only safe invitation metadata');
    const invited = await call(invitee,accept,'POST',{token:invitation.token});
    assertState(invited.ok && (await invited.json()).organisation_id===first,'recipient joins exactly the invited organisation');
    const repeat = await call(invitee,accept,'POST',{token:invitation.token});
    assertState(repeat.status===404,'a consumed invitation stays closed');

    step = 'verify assigned membership and role boundaries';
    const accessed = await call(invitee,team);
    const membership = await accessed.json();
    assertState(accessed.ok && membership.organisation?.id===first && membership.role==='staff','recipient has only the assigned tenant role');
    assertState((await call(invitee,invites)).status===404,'staff cannot read the invitation list');
    assertState((await call(invitee,'/v1/organisations/'+second)).status===404,'accepted membership grants no access to another tenant');
    const memberReply = await call(owner,members);
    const roster = (await memberReply.json()).members;
    assertState(memberReply.ok && roster.length===2 &&
      roster.some(row=>row.user_id===owner.uid && row.role==='owner' && row.status==='active') &&
      roster.some(row=>row.user_id===invitee.uid && row.role==='staff' && row.status==='active'),'roster contains exactly the intended active accounts');

    step = 'preserve the last active owner and enforce removal';
    const lastOwner = await call(owner,members+'/'+owner.uid,'DELETE');
    assertState(lastOwner.status===409 && (await lastOwner.json()).error==='last_active_owner',
      'the last active owner cannot be removed');
    assertState((await call(owner,members+'/'+invitee.uid,'DELETE')).status===204,'the owner can remove their staff member');
    assertState((await call(invitee,team)).status===404,'the removed member loses tenant access');

    step = 'revoke a pending invitation and verify the audit trail';
    const pending = await issue(independent.email,'customer');
    assertState((await call(owner,invites+'/'+pending.id,'DELETE')).status===204,'owner can revoke a pending invitation');
    const lateAccept = await call(independent,accept,'POST',{token:pending.token});
    assertState(lateAccept.status===404,`revoked invitation stays closed for its recipient (actual HTTP ${lateAccept.status})`);
    const audit = await get(base+'/rest/v1/identity_audit_log?select=user_id,action&action=in.(invitation_created,invitation_accepted,invitation_revoked,membership_removed)',{
      headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
    });
    const entries = await audit.json();
    assertState(audit.ok && entries.length===5 &&
      entries.filter(row=>row.user_id===owner.uid && row.action==='invitation_created').length===2 &&
      entries.filter(row=>row.user_id===invitee.uid && row.action==='invitation_accepted').length===1 &&
      entries.filter(row=>row.user_id===owner.uid && row.action==='invitation_revoked').length===1 &&
      entries.filter(row=>row.user_id===owner.uid && row.action==='membership_removed').length===1,
      'audit records exactly the completed invitation and membership transitions');
    console.log('PASS Identity API tenant isolation: scoped discovery and roster, assigned staff role, single-use acceptance, pending revocation, last-owner protection, membership removal and matching audit');
  } catch (error) {
    console.error(`FAIL Identity API tenant at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if(api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyServiceCredentials() {
  let api;
  let step = 'start disposable Identity API';
  try {
    api = await openFixtureIdentityApi();
    const call = (token, path, method = 'GET', body) => get(`http://127.0.0.1:${api.address().port}` + path, {
      method,
      headers: {
        authorization: 'Bearer ' + token,
        ...(body === undefined ? {} : {'content-type':'application/json'}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const owner = async name => {
      const provider = createClient(base, 'synthetic-local-publishable-key', {
        auth: {flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const flow = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `credential-${randomUUID()}@identity.invalid`;
      const signup = await flow.signUp(email,randomUUID()+'T9!');
      assertState(!signup.error && signup.data.user?.id,'synthetic credential owner signup');
      const landing = await follow((await localMail([email],'signup')).get(email));
      const checked = await flow.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      const session = checked.data.session;
      assertState(!checked.error && session?.user.id===signup.data.user.id,'verified credential owner');
      const org = await call(session.access_token,'/v1/organisations','POST',{name});
      assertState(org.status===201,'create disposable organisation');
      const result = await org.json();
      assertState(result.role==='owner' && result.organisation?.id,'scoped organisation owner');
      return {id:session.user.id, token:session.access_token, org:result.organisation.id};
    };

    step = 'register confidential and public clients';
    const current = await owner('Credential operator');
    const other = await owner('Other operator');
    const clients = '/v1/organisations/'+current.org+'/clients';
    const register = async type => {
      const reply = await call(current.token,clients,'POST',{
        name:'Fixture '+type, client_type:type, redirect_uris:[base+'/verified'],
      });
      assertState(reply.status===201,'register synthetic '+type+' client');
      return (await reply.json()).id;
    };
    const client = await register('confidential');
    const publicClient = await register('public');
    const credentials = clients+'/'+client+'/credentials';
    const introspect = secret => call(secret,'/v1/service-credentials/introspect','POST');
    const issue = async name => {
      const reply = await call(current.token,credentials,'POST',{name,expires_in_days:1});
      assertState(reply.status===201 && reply.headers.get('cache-control')==='no-store','non-cacheable one-time issuance');
      const issued = await reply.json();
      const ttl = Date.parse(issued.expires_at)-Date.now();
      assertState(issued.id && issued.one_time_display && /^tai_sk_[0-9a-f]{64}$/.test(issued.secret) &&
        ttl>86_300_000 && ttl<=86_400_000,'new bounded opaque credential');
      return issued;
    };
    const requireActive = async issued => {
      const reply = await introspect(issued.secret);
      assertState(reply.status===200 && reply.headers.get('cache-control')==='no-store','active credential introspection');
      const result = await reply.json();
      assertState(result.active && result.credential_id===issued.id && result.client_id===client &&
        result.organisation_id===current.org && result.scopes?.length===1 &&
        result.scopes[0]==='identity:service:read' && Date.parse(result.expires_at)===Date.parse(issued.expires_at) &&
        !Object.hasOwn(result,'secret') && !Object.hasOwn(result,'secret_digest'),'read scope and safe introspection metadata');
    };
    step = 'deny public clients and keep listing tenant-scoped';
    assertState((await call(current.token,clients+'/'+publicClient+'/credentials','POST',{name:'Not issued'})).status===404,
      'public client does not receive a service key');
    assertState((await call(other.token,credentials)).status===404,'other tenant cannot list credentials');

    step = 'issue and verify both keys before consumer cutover';
    const prior = await issue('Before rotation');
    await requireActive(prior);
    const replacement = await issue('After rotation');
    assertState(prior.id!==replacement.id && prior.secret!==replacement.secret,'replacement is unique');
    await requireActive(prior);
    await requireActive(replacement);
    const list = await call(current.token,credentials);
    assertState(list.ok,'current tenant can list metadata');
    const rows = (await list.json()).credentials;
    assertState(rows.length===2 && rows.every(row =>
      /^tai_sk_[0-9a-f]{8}$/.test(row.secret_hint) &&
      !Object.hasOwn(row,'secret') && !Object.hasOwn(row,'secret_digest')
    ),'listing exposes hints only');

    step = 'revoke prior key and preserve the replacement';
    assertState((await call(other.token,credentials+'/'+prior.id,'DELETE')).status===404,'other tenant cannot revoke a key');
    assertState((await call(current.token,credentials+'/'+prior.id,'DELETE')).status===204,'operator revokes original key');
    assertState((await introspect(prior.secret)).status===401,'retired key no longer introspects');
    await requireActive(replacement);

    step = 'revoke parent client and confirm durable action audit';
    assertState((await call(current.token,clients+'/'+client,'DELETE')).status===204,'operator revokes the parent client');
    assertState((await introspect(replacement.secret)).status===401,'parent revocation closes remaining key');
    const audit = await get(base+'/rest/v1/identity_audit_log?select=action,user_id&action=in.(service_credential_issued,service_credential_revoked,developer_client_revoked)&order=id',{
      headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY},
    });
    assertState(audit.ok,'read disposable audit');
    const recorded = await audit.json();
    assertState(recorded.every(row=>row.user_id===current.id) && recorded.map(row=>row.action).join(',')===
      'service_credential_issued,service_credential_issued,service_credential_revoked,developer_client_revoked',
      'each successful action is audited once and no denied action is recorded as success');
    console.log('PASS API service credentials: one-time issuance, scoped cutover overlap, retirement, client revocation and audit');
  } catch (err) {
    throw Error('API service credential qualification failed during '+step+': '+(err?.code==='ERR_ASSERTION'?err.message:err?.name));
  } finally {
    if (api) {
      api.closeAllConnections();
      await new Promise(resolve=>api.close(resolve));
    }
  }
}

async function qualifyApiSignupResend() {
  let step = 'start the local API and register a synthetic account';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const email = `resend-${randomUUID()}@identity.invalid`;
    const password = randomUUID()+'F7!';
    const duplicatePassword = randomUUID()+'S3!';
    const post = (path,body) => get(apiUrl+path,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),
    });
    const passwordPolicy = process.env.LOCAL_REGISTRATION_PASSWORD_POLICY === 'true';
    const weak = 'synthetic123';
    const unusedEmail = `weak-${randomUUID()}@identity.invalid`;
    const weakReply = async address => {
      const response = await post('/auth/register', { email: address, password: weak });
      const body = JSON.stringify(await response.json());
      assertState(response.status === 422 &&
        body === JSON.stringify({ error: 'new_password_not_accepted' }),
        'provider-only weak password refusal returns a fixed public response');
      return body;
    };
    let weakUnknown;
    if (passwordPolicy) {
      step = 'check provider-only password rejection for an unused synthetic address';
      weakUnknown = await weakReply(unusedEmail);
      step = 'register with a provider-accepted password';
    }
    const signup = await post('/auth/register',{email,password});
    const registeredAt = Date.now();
    const neutral = await signup.text();
    assertState(signup.status===202,'registration returns neutral acceptance');
    const first = (await localMail([email],'signup')).get(email);
    const unconfirmed = await post('/auth/login',{email,password});
    const unconfirmedData = await unconfirmed.json();
    assertState(unconfirmed.status===401 && unconfirmedData.error==='invalid_credentials' &&
      !Object.hasOwn(unconfirmedData,'access_token'),'unconfirmed sign-in returns the generic denial without a token');

    step = 'verify the provider cooldown preserves the ordinary response without sending extra mail';
    assertState(Date.now()-registeredAt<3500,'fixture remains within the provider resend cooldown');
    const existing = await post('/auth/resend',{email});
    assertState(existing.status===202 && await existing.text()===neutral,
      'a resend during provider cooldown keeps the ordinary public reply');
    const duringCooldown = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
    assertState(duringCooldown.messages.filter(message=>message.To?.some(to=>to.Address===email)).length===1,
      'neutral cooldown response does not deliver a second message');
    await sleep(Math.max(0,registeredAt+4300-Date.now()));
    const afterCooldown = await post('/auth/resend',{email});
    assertState(afterCooldown.status===202 && await afterCooldown.text()===neutral,'an allowed resend keeps the same public reply');
    const fresh = (await localMail([email],'signup',callback,first.href)).get(email);
    assertState(fresh.href!==first.href,'a fresh verification email was issued for the pending account');
    await follow(fresh);

    step = 'sign in after verification and retry confirmed account registration';
    const provider = createClient(base,'synthetic-local-publishable-key',{
      auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
    });
    const signIn = async secret => {
      const response = await post('/auth/login',{email,password:secret});
      const data = await response.json();
      return {response,data};
    };
    const active = await signIn(password);
    assertState(active.response.ok && typeof active.data.access_token==='string','official API sign-in works once email is verified');
    const firstUser = await provider.auth.getUser(active.data.access_token);
    assertState(!firstUser.error && firstUser.data.user?.email===email &&
      firstUser.data.user?.email_confirmed_at,'provider identifies the intended verified account');

    if (process.env.LOCAL_REGISTRATION_NEUTRAL_ERROR === 'true') {
      const direct = await provider.auth.signUp({email,password:duplicatePassword});
      assertState(direct.error?.code === 'user_already_exists',
        'the disposable provider emits the explicit duplicate registration code for the fixture');
    }
    if (passwordPolicy) {
      step = 'check identical weak-password feedback for the same verified account';
      const forExisting = await weakReply(email);
      assertState(forExisting === weakUnknown, 'weak password messaging does not distinguish a verified account');
      const messages = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
      const forAddress = addr => messages.messages.filter(m => m.To?.some(to => to.Address === addr)).length;
      assertState(forAddress(unusedEmail) === 0 && forAddress(email) === 2,
        'rejected requests deliver no verification mail to either address');
      step = 'verify ordinary duplicate signup and original account continuity';
    }
    const duplicate = await post('/auth/register',{email,password:duplicatePassword});
    assertState(duplicate.status===202 && await duplicate.text()===neutral,'duplicate confirmed signup is neutral');
    const wrong = await signIn(duplicatePassword);
    const stillActive = await signIn(password);
    assertState(wrong.response.status===401 && wrong.data.error==='invalid_credentials' &&
      !Object.hasOwn(wrong.data,'access_token'),'duplicate signup does not replace the valid credential');
    assertState(stillActive.response.ok && stillActive.data.access_token,'original account remains usable');
    const finalUser = await provider.auth.getUser(stillActive.data.access_token);
    assertState(!finalUser.error && finalUser.data.user?.id===firstUser.data.user.id,
      'no duplicate identity or replacement principal was created');
    if (process.env.LOCAL_REGISTRATION_NEUTRAL_ERROR === 'true') {
      console.log('PASS Identity registration: provider duplicate error is neutral, and the original account remains unchanged');
    }
    if (passwordPolicy) console.log('PASS registration password policy: strict provider refusal is identical for unused and verified synthetic addresses, with no mail for rejected requests');
    console.log('PASS Identity registration and resend: cooldown preserves neutral response, fresh email verifies the account, duplicate preserves original identity');
  } catch(error) {
    console.error(`FAIL Identity signup/resend at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if (api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyTestLabBoundary(checkout) {
  let step = 'prepare verified synthetic product identities';
  try {
    const {createApiAccess,requirePermission} = await import(pathToFileURL(checkout+'/backend/src/api-access.js').href);
    const publishableKey = 'synthetic-local-publishable-key';
    async function createAccount() {
      const provider = createClient(base,publishableKey,{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const auth = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `testlab-fixture-${randomUUID()}@identity.invalid`;
      const result = await auth.signUp(email,randomUUID()+'B7!');
      const uid = result.data?.user?.id;
      assertState(!result.error && uid,'synthetic account created');
      const mail = await localMail([email],'signup');
      const landing = await follow(mail.get(email));
      const confirmed = await auth.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      const session = confirmed.data?.session;
      assertState(!confirmed.error && session?.user.id===uid,'expected synthetic account verified');
      return {auth,uid,session};
    }
    const member = await createAccount();
    const unrelated = await createAccount();
    const access = createApiAccess({
      mode:'identity',identityOrigin:base,publishableKey,
      grants:[{userId:member.uid,tenantId:'fixture-tenant',projects:['fixture-project'],
        permissions:['runs:read'],requireMfa:true}],
      request:(target, options) => {
        assertState(target===base+'/auth/v1/user','TestLab verifies at the exact disposable provider');
        return get(target,options);
      },
    });
    const authenticate = token => access.authenticate('Bearer '+token);
    step = 'deny product access without the grant or verified TOTP';
    await assert.rejects(authenticate(member.session.access_token),e=>e?.status===403 && e?.code==='ACCESS_DENIED');
    await assert.rejects(authenticate(unrelated.session.access_token),e=>e?.status===403 && e?.code==='ACCESS_DENIED');
    step = 'verify genuine step-up and use the scoped TestLab grant';
    const factor = await member.auth.mfa.enrollTotp('Synthetic TestLab authenticator');
    assertState(!factor.error && factor.data?.type==='totp','provider returns synthetic enrollment');
    const totp = fixtureAuthenticatorCode(factor.data.totp.secret,Math.floor(Date.now()/30_000));
    const stepped = await member.auth.mfa.verifyTotp(factor.data.id,totp);
    assertState(!stepped.error,'provider verifies synthetic TOTP');
    const updated = await member.auth.getSession();
    assertState(!updated.error && updated.data.session?.user.id===member.uid,'step-up is for the same fixture account');
    const principal = await authenticate(updated.data.session.access_token);
    assertState(principal.userId===member.uid && principal.tenantId==='fixture-tenant','TestLab returns only the configured product principal');
    requirePermission(principal,'runs:read','fixture-project');
    assert.throws(()=>requirePermission(principal,'runs:read','foreign-fixture-project'),e=>e?.status===403);
    assert.throws(()=>requirePermission(principal,'runs:submit','fixture-project'),e=>e?.status===403);
    console.log('PASS TestLab authorization with real Identity provider: verified MFA, product grant, scoped project and permission');
  } catch(error) {
    console.error(`FAIL TestLab Identity boundary at ${step}: ${error instanceof assert.AssertionError ? 'acceptance assertion did not pass' : 'request failed'}`);
    process.exitCode = 1;
  }
}

async function qualifyApiDeletion() {
  let step = 'create verified synthetic accounts and start the disposable API';
  let api, hooks;
  try {
    api = await openFixtureIdentityApi();
    ({hooks} = await import('../../backend/dist/hooks.js'));
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const createAccount = async () => {
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const auth = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `deletion-${randomUUID()}@identity.invalid`;
      const password = randomUUID()+'D8!';
      const signup = await auth.signUp(email,password);
      const uid = signup.data?.user?.id;
      assertState(!signup.error && uid,'synthetic account registered');
      const mail = await localMail([email],'signup');
      const landing = await follow(mail.get(email));
      const confirmed = await auth.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      assertState(!confirmed.error && confirmed.data.session?.user.id===uid,'expected synthetic account confirmed');
      return {provider,uid,email,password,session:confirmed.data.session};
    };
    const pending = await createAccount();
    const clear = await createAccount();
    const call = (account,method,path,body) => get(apiUrl+path,{
      method,headers:{authorization:'Bearer '+account.session.access_token,'content-type':'application/json'},
      body:JSON.stringify(body),
    });
    const attempt = (account,password=account.password) =>
      call(account,'DELETE','/account',{password,confirm:'DELETE'});
    const checkError = async (response,status,error) =>
      assertState(response.status===status && (await response.json()).error===error,
        `deletion returns expected HTTP ${status} ${error} (actual ${response.status})`);

    step = 'deny deletion when host lifecycle hooks are absent';
    await checkError(await attempt(pending),501,'account_deletion_not_configured');
    const hookCalls = [];
    hooks.listSubscriptions = async uid => { hookCalls.push(['billing',uid]); return []; };
    hooks.cancelSubscription = async () => { throw Error('fixture has no subscriptions'); };
    hooks.deleteUserData = async uid => { hookCalls.push(['cleanup',uid]); };

    step = 'deny incorrect password, ownership conflict and pending product dependency';
    await checkError(await attempt(pending,'not-the-fixture-password'),401,'reauthentication_failed');
    const org = await call(pending,'POST','/v1/organisations',{name:'Synthetic deletion ownership check'});
    assertState(org.status===201,'pending account owns a synthetic organisation');
    await checkError(await attempt(pending),409,'transfer_organisation_ownership');
    // Seed only the disposable DB; the account API cannot release this row.
    const rest = (path,options={}) => get(base+'/rest/v1/'+path,{
      ...options,headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY,...options.headers},
    });
    const blocked = await createAccount();
    assertState(/^[0-9a-f-]{36}$/.test(blocked.uid),'the synthetic provider returned an account UUID');
    // Only the separately trusted fixture database operator seeds this row.
    // The app's service provider connection cannot register product mappings.
    await promisify(execFile)(process.env.LOCAL_EVIDENCE_PSQL, [
      '-XwAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','38432','-U','postgres','-d','postgres','-c',
      `insert into public.identity_product_erasure_dependencies(user_id,product) values ('${blocked.uid}'::uuid,'fixture-product')`,
    ], {cwd:process.cwd(),env:{HOME:process.cwd(),PGPASSWORD:readFileSync('pg-password','utf8').trim(),
      PGOPTIONS:'-c statement_timeout=3000',PGCONNECT_TIMEOUT:'3'},timeout:4000,maxBuffer:4096});
    await checkError(await attempt(blocked),409,'product_cleanup_pending');
    assertState(hookCalls.length===0,'no billing or cleanup executes for any denied request');

    step = 'fail closed before cancellation or deletion when the intent cannot be audited';
    let cancellationCalls = 0;
    const listWithoutFixtureSubscription = hooks.listSubscriptions;
    const cancelWithoutFixtureSubscription = hooks.cancelSubscription;
    hooks.listSubscriptions = async () => [{id:'synthetic-direct-subscription',store:'direct',status:'active',accessUntil:null}];
    hooks.cancelSubscription = async () => { cancellationCalls++; throw Error('unexpected cancellation during an audit outage'); };
    deletionAuditUnavailable = true;
    try {
      await checkError(await attempt(clear),503,'audit_unavailable');
      assertState(cancellationCalls===0 && hookCalls.length===0 &&
        (await call(clear,'GET','/account/sessions')).ok,
        'audit failure prevents both cancellation and cleanup while the eligible customer remains active');
    } finally {
      deletionAuditUnavailable = false;
      hooks.listSubscriptions = listWithoutFixtureSubscription;
      hooks.cancelSubscription = cancelWithoutFixtureSubscription;
    }

    step = 'stop before cancellation or cleanup when other-session logout is not confirmed';
    hooks.listSubscriptions = async () => [{id:'synthetic-direct-subscription',store:'direct',status:'active',accessUntil:null}];
    hooks.cancelSubscription = async () => { cancellationCalls++; throw Error('unexpected cancellation without logout confirmation'); };
    deletionLogoutUnconfirmed = true;
    try {
      await checkError(await attempt(clear),502,'session_revoke_unconfirmed');
      assertState(cancellationCalls===0 && hookCalls.length===0 &&
        (await call(clear,'GET','/account/sessions')).ok,
        'uncertain logout leaves current account active and prevents cancellation and cleanup');
    } finally {
      deletionLogoutUnconfirmed = false;
      hooks.listSubscriptions = listWithoutFixtureSubscription;
      hooks.cancelSubscription = cancelWithoutFixtureSubscription;
    }

    step = 'delete only the independent eligible synthetic account';
    const deleted = await attempt(clear);
    assertState(deleted.ok && (await deleted.json()).deleted===true,'Identity confirms hard deletion of the eligible account');
    const old = await clear.provider.auth.signInWithPassword({email:clear.email,password:clear.password});
    assertState(old.error && !old.data.session,'provider no longer signs in the deleted synthetic identity');
    assertState((await call(pending,'GET','/account/sessions')).ok && (await call(blocked,'GET','/account/sessions')).ok,
      'both ineligible accounts retain their active sessions');
    assertState(hookCalls.length===3 && hookCalls[0][0]==='billing' &&
      hookCalls[1][0]==='billing' && hookCalls[2][0]==='cleanup' &&
      hookCalls.every(item=>item[1]===clear.uid),'only the eligible account reaches billing and cleanup');
    const audit = await rest('identity_audit_log?select=user_id&action=eq.account_deleted');
    const entries = await audit.json();
    assertState(audit.ok && entries.length===1 && entries[0].user_id===null,'only completed deletion produces anonymized audit');
    const intent = await rest('identity_audit_log?select=user_id&action=eq.account_deletion_intent_recorded');
    const attempts = await intent.json();
    assertState(intent.ok && attempts.length===2 && attempts.every(row=>row.user_id===null),
      'both preflight-approved requests record separate anonymized intents, not completion');
    console.log('PASS Identity API deletion: missing hooks, wrong password, last owner and pending product, unavailable audit and unconfirmed logout blocked; only eligible synthetic identity removed');
  } catch (error) {
    console.error(`FAIL Identity API deletion at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    if (hooks) {
      delete hooks.listSubscriptions;
      delete hooks.cancelSubscription;
      delete hooks.deleteUserData;
    }
    api?.closeAllConnections();
    if (api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyManagedOAuth() {
  let step = 'create a verified synthetic product operator and a public client';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const provider = createClient(base,'synthetic-local-publishable-key',{
      auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
    });
    const auth = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
    const email = `registry-${randomUUID()}@identity.invalid`;
    const signup = await auth.signUp(email,randomUUID()+'O2!');
    assertState(!signup.error && signup.data.user?.id,'synthetic signup succeeds');
    const mail = await localMail([email],'signup');
    const landing = await follow(mail.get(email));
    const confirmed = await auth.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
    assertState(!confirmed.error && confirmed.data.session?.user.id===signup.data.user.id,'operator verified');
    const call = (path, body) => get(apiUrl+path,{
      method:'POST',headers:{authorization:'Bearer '+confirmed.data.session.access_token,'content-type':'application/json'},
      body:JSON.stringify(body),
    });
    const created = await call('/v1/organisations',{name:'Synthetic OAuth Team'});
    const org = (await created.json()).organisation?.id;
    assertState(created.status===201 && org,'organisation created');
    const callbackUri = base+'/fixture-product-callback';
    const registered = await call('/v1/organisations/'+org+'/clients',{
      name:'Synthetic OAuth Client',client_type:'public',redirect_uris:[callbackUri],
    });
    const client = (await registered.json()).id;
    assertState(registered.status===201 && client,'public client metadata created');

    const backend = fileURLToPath(new URL('../../backend/',import.meta.url));
    const command = (verb) => promisify(execFile)(process.execPath,
      ['--import','tsx','scripts/manage-oauth-client.ts',verb,org,client],
      {cwd:backend,env:process.env,timeout:10000,maxBuffer:16384});
    const readOptions = async verb => JSON.parse((await command(verb)).stdout.trim());

    step = 'provision and independently confirm provider registration';
    const provisioned = await readOptions('provision');
    assertState(provisioned.issuer===base+'/auth/v1' && typeof provisioned.clientId==='string' &&
      provisioned.redirectUris?.length===1 && provisioned.redirectUris[0]===callbackUri,
      'provider registration uses the exact synthetic callback');
    const repeated = await readOptions('provision');
    const checked = await readOptions('configuration');
    assertState(repeated.clientId===provisioned.clientId && checked.clientId===provisioned.clientId,
      'provision retry and checked configuration return the same provider registration');

    if (process.env.LOCAL_OAUTH_CONSENT === 'true') {
      const oidc = process.env.LOCAL_OIDC_CLAIMS === 'true';
      const registration = {issuer:provisioned.issuer,clientId:provisioned.clientId,redirectUri:callbackUri};
      const selected = new Map();
      const storage = {
        getItem:key=>selected.get(key) ?? null,
        setItem:(key,value)=>selected.set(key,value),
        removeItem:key=>selected.delete(key),
      };
      const consent = createConsentClient(base,'synthetic-local-publishable-key');
      const token = confirmed.data.session.access_token;
      const storageKey = 'fixture:oauth';
      const openConsent = async () => {
        const {authorizationUrl} = await beginStoredAuthorization({registration,storage,storageKey,scope:oidc ? 'openid email' : 'email'});
        const reply = await get(authorizationUrl,{redirect:'manual'});
        assertState(reply.status===302 || reply.status===303,'provider sends the public client to consent');
        const destination = new URL(reply.headers.get('location'));
        const id = authorizationId(destination.search);
        assertState(destination.origin===base && destination.pathname==='/oauth/consent' && id,
          'provider reaches the pinned Identity consent route');
        const result = await consent.load(id,token,AbortSignal.timeout(5000));
        assertState(result.kind==='decision' && result.details.callback.href===callbackUri &&
          result.details.clientName.includes('Synthetic OAuth Client'),'consent shows the registered client and exact callback');
        return {id,callback:result.details.callback};
      };
      const decide = ({id,callback},action) => consent.decide(id,token,action,callback,AbortSignal.timeout(5000));
      let exchanges=0;
      const fetcher = (endpoint,options) => {
        assertState(endpoint.href===base+'/auth/v1/oauth/token','token requests use only the approved local issuer');
        exchanges++;
        return get(endpoint,options);
      };
      const exchange = callbackUrl => exchangeStoredCallback({callbackUrl,registration,storage,storageKey,fetcher});

      step = 'deny the first consent request without exchanging tokens';
      const declined = await decide(await openConsent(),'deny');
      await assert.rejects(exchange(declined),error=>error.message==='oauth_authorization_denied');
      assertState(exchanges===0 && storage.getItem(storageKey)===null,'denial clears the pending transaction and makes no token request');

      step = 'approve a new authorization and redeem through the actual PKCE SDK';
      const accepted = await decide(await openConsent(),'approve');
      step = 'exchange the approved authorization code with the provider';
      const tokens = await exchange(accepted);
      assertState(typeof tokens.access_token==='string' && exchanges===1 && storage.getItem(storageKey)===null,
        'the SDK exchanges the approved code exactly once using its saved verifier');
      if (oidc) {
        step = 'verify the signed ID token using the pinned local issuer key';
        const discovery = await get(registration.issuer+'/.well-known/openid-configuration',{redirect:'error'});
        const metadata = await discovery.json();
        const jwksUri = registration.issuer+'/.well-known/jwks.json';
        assertState(discovery.ok && metadata.issuer===registration.issuer && metadata.jwks_uri===jwksUri &&
          metadata.token_endpoint===registration.issuer+'/oauth/token','discovery keeps the configured issuer endpoints');
        const keysResponse = await get(jwksUri,{redirect:'error'});
        const {keys} = await keysResponse.json();
        const parts = tokens.id_token?.split('.');
        assertState(keysResponse.ok && Array.isArray(keys) && parts?.length===3,'provider returns keys and a signed ID token');
        const [headerBytes,claimsBytes,signatureBytes] = parts;
        const read = bytes => JSON.parse(Buffer.from(bytes,'base64url').toString('utf8'));
        const header = read(headerBytes);
        const key = keys.find(candidate=>candidate.kid===header.kid);
        assertState(header.alg==='ES256' && key?.kty==='EC' && key.crv==='P-256' &&
          !Object.hasOwn(key,'d'),'public provider key matches the fixture algorithm');
        assertState(verifySignature('sha256',Buffer.from(headerBytes+'.'+claimsBytes),
          {key:createPublicKey({key,format:'jwk'}),dsaEncoding:'ieee-p1363'},
          Buffer.from(signatureBytes,'base64url')),'ID token signature verifies with the issuer public key');
        const claims = read(claimsBytes);
        const audiences = typeof claims.aud==='string' ? [claims.aud] : claims.aud;
        assertState(claims.iss===registration.issuer && Array.isArray(audiences) &&
          audiences.length===1 && audiences[0]===registration.clientId &&
          claims.sub===signup.data.user.id && claims.email===email &&
          claims.email_verified===true && Number.isSafeInteger(claims.exp) && claims.exp>Date.now()/1000,
          'signed ID token binds issuer, exact client, verified account and future expiry');
        console.log('PASS OpenID ID token: pinned discovery, ES256 signature, issuer, audience, subject and expiry verified');
      }
      step = 'read the legitimate OAuth UserInfo response';
      const productUser = await get(base+'/auth/v1/oauth/userinfo',{headers:{authorization:'Bearer '+tokens.access_token}});
      const details = await productUser.json();
      assertState(productUser.ok && details.sub===signup.data.user.id && details.email===email,'the provider returns only the intended OAuth principal');
      await assert.rejects(exchange(accepted),error=>error.message==='missing_oauth_transaction');
      assertState(exchanges===1,'a repeated callback does not contact the provider for another token');
      console.log('PASS OAuth consent and PKCE: denied request performs no exchange; approved request exchanges once for the intended subject');
    }

    step = 'revoke using the operator command and verify both records';
    await command('revoke');
    await command('revoke');
    const service = {headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY}};
    const removed = await get(base+'/auth/v1/admin/oauth/clients/'+provisioned.clientId,service);
    const persisted = await get(base+'/rest/v1/identity_developer_clients?select=oauth_state,revoked_at&id=eq.'+client,service);
    const entries = await persisted.json();
    assertState(removed.status===404 && persisted.ok && entries.length===1 &&
      entries[0].oauth_state==='revoked' && entries[0].revoked_at,'provider client is gone and registry records revocation');
    console.log('PASS managed OAuth lifecycle: actual registry and provider provision, recheck, retry, and revoke a synthetic public client');
  } catch (error) {
    const knownReason = ['oauth_token_exchange_failed','invalid_token_response','invalid_oauth_response',
      'unexpected_oauth_parameter','oauth_state_mismatch','Authorization unavailable','Invalid OAuth response'].includes(error?.message);
    console.error(`FAIL managed OAuth at ${step}: ${error instanceof assert.AssertionError || knownReason ? error.message : 'request or operator process failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if (api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyIdentityAccessWindows() {
  const api = await openFixtureIdentityApi();
  try {
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const createAccount = async () => {
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const auth = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `window-${randomUUID()}@identity.invalid`;
      const password = randomUUID()+'T9!';
      const signup = await auth.signUp(email,password);
      assertState(!signup.error && signup.data.user?.id,'synthetic sign-up accepted');
      const landing = await follow((await localMail([email],'signup')).get(email));
      const confirmed = await auth.exchangeCallbackCode(landing.searchParams.get('code')??'');
      assertState(!confirmed.error && confirmed.data.session?.user.id===signup.data.user.id,'synthetic account confirmed');
      const session = confirmed.data.session;
      const claims = JSON.parse(Buffer.from(session.access_token.split('.')[1],'base64url'));
      assertState(/^[0-9a-f-]{36}$/.test(claims.session_id) &&
        claims.exp > Math.floor(Date.now()/1000)+120,'fixture uses a genuinely issued unexpired access token');
      return {provider, session, id:claims.session_id, email,password};
    };
    const control = await createAccount();
    const aged = await createAccount();
    const idle = await createAccount();
    const call = account => get(apiUrl+'/me',{headers:{authorization:'Bearer '+account.session.access_token}});
    const check = async(response,status,error) => {
      assertState(response.status===status && (await response.json()).error===error,
        `Identity access window returns ${status} ${error}, observed ${response.status}`);
    };
    const runSql = async(sql)=>(await promisify(execFile)(process.env.LOCAL_EVIDENCE_PSQL,[
      '-XwAtq','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','38432','-U','postgres','-d','postgres','-c',sql,
    ],{cwd:process.cwd(),env:{HOME:process.cwd(),PGPASSWORD:readFileSync('pg-password','utf8').trim(),
      PGOPTIONS:'-c statement_timeout=3000',PGCONNECT_TIMEOUT:'3'},timeout:4000,maxBuffer:4096})).stdout.trim();
    await check(await call(control),503,'session_validation_unavailable');
    await runSql('insert into public.identity_access_session_window(absolute_seconds,idle_seconds) values (60,30)');
    assertState((await call(control)).ok,'current control session is usable');
    await runSql(`update auth.sessions set created_at=now()-interval '100 seconds',
      refreshed_at=timezone('UTC',now()) where id='${aged.id}'::uuid;`);
    await runSql(`update auth.sessions set created_at=now()-interval '45 seconds',
      refreshed_at=timezone('UTC',now()-interval '40 seconds') where id='${idle.id}'::uuid;`);
    assertState(!(await aged.provider.auth.getUser(aged.session.access_token)).error,
      'provider still verifies the unexpired bearer without this separate API policy');
    await check(await call(aged),401,'session_expired');
    await check(await call(idle),401,'session_expired');
    const refresh = await get(apiUrl+'/auth/refresh',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({refresh_token:aged.session.refresh_token})});
    await check(refresh,401,'session_expired');
    assertState((await call(control)).ok,'unrelated active session remains usable');
    const noPermission=await runSql("select not has_table_privilege('service_role','public.identity_access_session_window','INSERT,UPDATE,DELETE')");
    assertState(noPermission==='t','the runtime cannot configure the access window');
    console.log('PASS optional Identity API access windows: unavailable policy fails closed, idle and absolute expiry deny unexpired access, and absolute expiry withholds renewed credentials');

    const next = await control.provider.auth.signInWithPassword({email:control.email,password:control.password});
    assertState(!next.error && next.data.session?.user.id===control.session.user.id,
      'the same synthetic user gets a new provider session');
    const latest = {session:next.data.session};
    assertState((await call(control)).ok && (await call(latest)).ok,
      'both same-user accesses work before an API capacity is configured');
    await runSql('update public.identity_access_session_window set absolute_seconds=null,idle_seconds=null,max_sessions=1 where singleton');
    await check(await call(control),401,'session_limit_reached');
    const older = await get(apiUrl+'/auth/refresh',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({refresh_token:control.session.refresh_token})});
    await check(older,401,'session_limit_reached');
    assertState((await call(latest)).ok && (await call(idle)).ok,
      'newer session and unrelated account remain usable');
    assertState(!(await control.provider.auth.getUser(control.session.access_token)).error,
      'the capacity rule is an API boundary, not provider revocation');
    console.log('PASS optional Identity API session cap: older bearer and renewal withheld; newer and unrelated sessions remain active');
  } finally {
    api.closeAllConnections();
    await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyApiAccessExpiry(mode) {
  let step = 'confirm a synthetic account and receive an ordinary access token';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const provider = createClient(base,'synthetic-local-publishable-key',{
      auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
    });
    const auth = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
    const email = `api-expiry-${randomUUID()}@identity.invalid`;
    const signup = await auth.signUp(email,randomUUID()+'Q6!');
    const uid = signup.data?.user?.id;
    assertState(!signup.error && uid,'synthetic signup succeeds');
    const mail = await localMail([email],'signup');
    const landing = await follow(mail.get(email));
    const confirmation = await auth.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
    const ordinary = confirmation.data?.session;
    assertState(!confirmation.error && ordinary?.user.id===uid &&
      Number.isFinite(ordinary.expires_at),'provider confirms the synthetic account with a bounded session');
    const isCompact = /^[a-z0-9]{12}$/.test(ordinary.refresh_token);
    assertState(mode==='access' ? isCompact : !isCompact && ordinary.refresh_token.length>=20,
      'provider produced the requested refresh credential format');
    const inventory = access => get(apiUrl+'/account/sessions',{headers:{authorization:'Bearer '+access}});
    const currentSession = async response => {
      assertState(response.ok,'a valid access token can read its inventory');
      const row = (await response.json()).sessions?.find(item=>item.current_session===true);
      assertState(typeof row?.id==='string','inventory identifies the caller’s active session');
      return row.id;
    };
    const oldId = await currentSession(await inventory(ordinary.access_token));

    step = 'wait for provider access expiry without ending the underlying session';
    const windowMs = ordinary.expires_at * 1000 - Date.now();
    assertState(windowMs > 0 && windowMs <= 13_000,'the provider runs the short local token policy');
    await sleep(windowMs+450);
    const expired = await inventory(ordinary.access_token);
    const denied = await expired.json();
    assertState(expired.status===401 && denied.error==='unauthenticated' && !Object.hasOwn(denied,'sessions'),
      'expired access does not expose session inventory');

    step = 'refresh through the Identity API and use the same active session';
    const refreshed = await get(apiUrl+'/auth/refresh',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({refresh_token:ordinary.refresh_token}),
    });
    const replacement = await refreshed.json();
    assertState(refreshed.ok && typeof replacement.access_token==='string' &&
      replacement.access_token!==ordinary.access_token,
      'Identity supplies fresh access only after provider refresh (HTTP '+refreshed.status+', '+
        (['session_expired','authentication_unavailable','session_validation_unavailable','session_revoked'].includes(replacement.error) ? replacement.error : 'no recognized error')+')');
    const account = await provider.auth.getUser(replacement.access_token);
    assertState(!account.error && account.data.user?.id===uid,'replacement access stays bound to the same verified account');
    assertState(await currentSession(await inventory(replacement.access_token))===oldId,
      'replacement access still refers to the same session');
    assertState((await inventory(ordinary.access_token)).status===401,'refresh does not revive the expired access token');
    console.log(`PASS Identity access token expiry (${mode==='access' ? 'compact' : 'modern'}): expired bearer denied, checked API refresh restores the same active session`);
  } catch (error) {
    console.error(`FAIL Identity access token expiry at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if (api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifyConcurrentSessions(mode) {
  let step = 'create disposable accounts';
  let api;
  try {
    api = await openFixtureIdentityApi();
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const makeAccount = async () => {
      const provider = createClient(base,'synthetic-local-publishable-key',{
        auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
      });
      const auth = createIdentityAuth({supabase:provider,verificationUrl:callback,recoveryUrl:base+'/reset'});
      const email = `session-policy-${randomUUID()}@identity.invalid`;
      const password = randomUUID()+'S8!';
      const signup = await auth.signUp(email,password);
      assertState(!signup.error && signup.data.user?.id,'synthetic signup succeeds');
      const landing = await follow((await localMail([email],'signup')).get(email));
      const confirmed = await auth.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
      const session = confirmed.data.session;
      assertState(!confirmed.error && session?.user.id===signup.data.user.id,'synthetic confirmation has the expected principal');
      return {email,password,session};
    };
    const post = (route, body) => get(apiUrl+route,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),
    });
    const activeId = async token => {
      const inventory = await get(apiUrl+'/account/sessions',{headers:{authorization:'Bearer '+token}});
      assertState(inventory.ok,'active access token can read its inventory');
      const id = (await inventory.json()).sessions?.find(row=>row.current_session===true)?.id;
      assertState(typeof id==='string','inventory identifies only the caller’s current session');
      return id;
    };
    const getRefresh = credential => post('/auth/refresh',{refresh_token:credential});
    const requireRefresh = async (reply, expected) => {
      assertState(reply.ok,'active session refresh succeeds');
      const result = await reply.json();
      assertState(typeof result.access_token==='string' && typeof result.refresh_token==='string' &&
        await activeId(result.access_token)===expected,'refreshed credentials remain bound to the original session');
      return result;
    };

    const account = await makeAccount();
    const other = await makeAccount();
    const firstId = await activeId(account.session.access_token);
    const otherId = await activeId(other.session.access_token);

    step = 'refresh before a second sign-in';
    const firstRefreshed = await requireRefresh(await getRefresh(account.session.refresh_token),firstId);
    // Separate timestamps so provider refresh ordering does not depend on a tie.
    await sleep(1100);

    step = 'verify a second sign-in gets its own session';
    const login = await post('/auth/login',{email:account.email,password:account.password});
    assertState(login.ok,'second ordinary login succeeds');
    const second = await login.json();
    const secondId = await activeId(second.access_token);
    assertState(secondId!==firstId && secondId!==otherId,'a new login does not reuse either known session');

    step = 'check previous and unrelated sessions against the selected policy';
    const oldRefresh = await getRefresh(firstRefreshed.refresh_token);
    if (mode==='single') {
      const denied = await oldRefresh.json();
      assertState(oldRefresh.status===401 && denied.error==='session_expired' &&
        !Object.hasOwn(denied,'access_token') && !Object.hasOwn(denied,'refresh_token'),
        'provider single-session mode prevents previous refresh and returns no credentials');
      // The provider applies the setting at refresh, not instant bearer revocation.
      assertState(await activeId(firstRefreshed.access_token)===firstId,
        'already-issued in-window access remains separate from the refresh policy');
    } else {
      await requireRefresh(oldRefresh,firstId);
    }
    await requireRefresh(await getRefresh(second.refresh_token),secondId);
    await requireRefresh(await getRefresh(other.session.refresh_token),otherId);
    console.log(`PASS configured session policy (${mode}): fresh login has a new session; renewal matches policy and preserves unrelated accounts`);
  } catch (error) {
    console.error(`FAIL configured session policy at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  } finally {
    api?.closeAllConnections();
    if (api) await new Promise(resolve=>api.close(resolve));
  }
}

async function qualifySessionExpiry(mode) {
  let step = 'create verified synthetic sessions';
  try {
    const makeProvider = () => createClient(base,'synthetic-local-publishable-key',{
      auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
    });
    const primary = makeProvider();
    const auth = createIdentityAuth({supabase:primary,verificationUrl:callback,recoveryUrl:base+'/reset'});
    const email = `session-expiry-${randomUUID()}@identity.invalid`;
    const password = randomUUID()+'I6!';
    const signup = await auth.signUp(email,password);
    assertState(!signup.error && signup.data.user?.id,'synthetic account registered');
    const inbox = await localMail([email],'signup');
    const landing = await follow(inbox.get(email));
    const confirmed = await auth.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
    assertState(!confirmed.error && confirmed.data.user?.id===signup.data.user.id,'expected synthetic account confirmed');
    const uid = signup.data.user.id;
    const first = await primary.auth.signInWithPassword({email,password});
    assertState(!first.error && first.data.session?.user.id===uid,'first test session starts');
    const started = Date.now();

    const control = makeProvider();
    const signInControl = async () => {
      const result = await control.auth.signInWithPassword({email,password});
      assertState(!result.error && result.data.session?.user.id===uid,'independent control session starts');
      return result.data.session;
    };
    let liveSession = mode==='idle' ? await signInControl() : null;

    step = 'verify provider refresh within the configured window';
    await sleep(Math.max(0,started+6_000-Date.now()));
    let older = first.data.session;
    if (mode==='timebox') {
      const refreshed = await primary.auth.refreshSession(older);
      assertState(!refreshed.error && refreshed.data.session?.user.id===uid,'older session can refresh before the timebox closes');
      older = refreshed.data.session;
      liveSession = await signInControl();
    } else {
      const refreshed = await control.auth.refreshSession(liveSession);
      assertState(!refreshed.error && refreshed.data.session?.user.id===uid,'the control session refreshes before its idle deadline');
      liveSession = refreshed.data.session;
    }

    step = 'verify that expiry denies one session and preserves the active control';
    await sleep(Math.max(0,started+10_500-Date.now()));
    const expired = await primary.auth.refreshSession(older);
    const live = await control.auth.refreshSession(liveSession);
    assertState(expired.error?.code==='session_expired' && !expired.data.session,'expired provider session cannot refresh');
    assertState(!live.error && live.data.session?.user.id===uid,'the in-window session still refreshes');
    console.log(`PASS session ${mode}: provider denies the expired refresh and preserves the in-window control`);
  } catch (error) {
    console.error(`FAIL session ${mode} at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode = 1;
  }
}

async function qualifyMagicLink() {
  const linkCallback = base + '/sign-in/link';
  const ttl = Number(process.env.LOCAL_EMAIL_LINK_TTL ?? 0);
  const newClient = () => createClient(base, 'synthetic-local-publishable-key', {
    auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
  });
  const signupClient = newClient();
  const identity = createIdentityAuth({
    supabase: signupClient, verificationUrl: callback, recoveryUrl: base + '/reset',
  });
  const email = `link-${randomUUID()}@identity.invalid`;
  const password = randomUUID() + 'F9!';
  const result = await identity.signUp(email, password);
  const id = result.data.user?.id;
  assertState(!result.error && id, 'synthetic signup succeeds before link qualification');
  const signupMail = await localMail([email], 'signup');
  const confirmed = await follow(signupMail.get(email));
  const confirmation = await identity.exchangeCallbackCode(confirmed.searchParams.get('code') ?? '');
  assertState(!confirmation.error && confirmation.data.user?.id === id, 'ordinary signup is confirmed first');

  const api = await openFixtureIdentityApi();
  try {
    // The same SDK client retains the verifier. Only the challenge passes through the neutral API.
    const receipts = [];
    const registration = await get(`http://127.0.0.1:${api.address().port}/auth/passwordless/link`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, codeChallenge: 'A'.repeat(43), redirectTo: base + '/other' }),
    });
    assertState(registration.status === 400, 'caller-supplied callback is rejected before delivery');
    const transport = emailLinkTransport({
      providerUrl: base, apiUrl: `http://127.0.0.1:${api.address().port}`, callbackUrl: linkCallback, development: true,
      transport: async (input, init) => {
        const response = await fetch(input, init);
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.pathname === '/auth/passwordless/link') receipts.push({ status: response.status, body: await response.clone().text() });
        return response;
      },
    });
    const begin = () => createClient(base, 'synthetic-local-publishable-key', {
      auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
      global: { fetch: transport },
    });
    const missing = `absent-${randomUUID()}@identity.invalid`;
    const unknown = await begin().auth.signInWithOtp({ email: missing,
      options: { emailRedirectTo: linkCallback, shouldCreateUser: false },
    });
    assertState(!unknown.error && !unknown.data.session, 'neutral API receipt for unregistered address');
    const browser = begin();
    const issuedAfter = performance.now();
    const attempt = await browser.auth.signInWithOtp({
      email, options: { emailRedirectTo: linkCallback, shouldCreateUser: false },
    });
    assertState(!attempt.error && !attempt.data.session, 'passwordless request does not issue a session');
    assertState(!(await browser.auth.getSession()).data.session, 'browser is still signed out');
    assertState(receipts.length === 2 && receipts[0].status === 202 && receipts[1].status === 202 &&
      receipts[0].body === receipts[1].body, 'public receipts do not distinguish account eligibility');
    const messages = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
    assertState(!(messages.messages ?? []).some(message => message.To?.[0]?.Address === missing),
      'unregistered address receives no mail');
    const captured = await localMail([email], 'magiclink', linkCallback);
    const redeemed = await follow(captured.get(email), linkCallback);
    assertState(redeemed.hash === '' && [...redeemed.searchParams.keys()].every(key => key === 'code'),
      'callback carries no token, password or recovery payload');
    const code = redeemed.searchParams.get('code');
    assertState(code, 'provider supplies a PKCE callback code');
    const exchanged = await browser.auth.exchangeCodeForSession(code);
    assertState(!exchanged.error && exchanged.data.session?.user.id === id,
      'the same initiating client signs into its original verified account');
    const user = await browser.auth.getUser();
    assertState(!user.error && user.data.user?.id === id, 'provider confirms original account');
    const usedLink = await get(captured.get(email), { redirect: 'manual' });
    const redirect = usedLink.headers.get('location');
    const afterUse = redirect ? new URL(redirect, base) : null;
    assertState(usedLink.status >= 400 || (afterUse?.origin === base && !afterUse.searchParams.has('code') &&
      !afterUse.hash.includes('access_token')), 'the used email link does not issue another session credential');
    console.log('PASS disposable magic link: neutral API, verified account, same-client PKCE, no bearer in URL, and used link denied');
    if (ttl > 0) {
      assertState(Number.isSafeInteger(ttl) && ttl >= 10 && ttl <= 30,
        'a bounded disposable magic-link lifetime is configured');
      const hasNoCredentials = destination => {
        const fragment = new URLSearchParams(destination.hash.slice(1));
        return [destination.searchParams, fragment].every(part =>
          ['code','access_token','refresh_token'].every(key => !part.has(key)));
      };
      assertState(performance.now() - issuedAfter < ttl * 1000,
        'the consumed magic link is denied inside its original lifetime');
      const replay = await follow(captured.get(email), linkCallback);
      assertState(hasNoCredentials(replay),
        'the consumed magic link does not return any callback credential');

      const delayedAddress = `link-expiry-${randomUUID()}@identity.invalid`;
      const delayedSignupClient = newClient();
      const delayedIdentity = createIdentityAuth({supabase:delayedSignupClient,
        verificationUrl:callback,recoveryUrl:base+'/reset'});
      const delayedSignup = await delayedIdentity.signUp(delayedAddress,randomUUID()+'N5!');
      assertState(!delayedSignup.error && delayedSignup.data.user?.id,
        'a distinct synthetic signup exists before the expiry probe');
      const signUpLink = (await localMail([delayedAddress],'signup')).get(delayedAddress);
      const verifiedLink = await follow(signUpLink);
      const verified = await delayedIdentity.exchangeCallbackCode(verifiedLink.searchParams.get('code') ?? '');
      assertState(!verified.error &&
        verified.data.user?.id === delayedSignup.data.user?.id,
        'expiry probe has a distinct verified account');
      const delayedBrowser = begin();
      const delayed = await delayedBrowser.auth.signInWithOtp({email:delayedAddress,
        options:{emailRedirectTo:linkCallback,shouldCreateUser:false}});
      assertState(!delayed.error && !delayed.data.session,'an unused synthetic link is issued while signed out');
      const unused = (await localMail([delayedAddress],'magiclink',linkCallback)).get(delayedAddress);
      await sleep(ttl * 1000 + 250);
      const expired = await follow(unused,linkCallback);
      const fragment = new URLSearchParams(expired.hash.slice(1));
      assertState((expired.searchParams.get('error_code') ?? fragment.get('error_code')) === 'otp_expired' &&
        hasNoCredentials(expired) && !(await delayedBrowser.auth.getSession()).data.session,
        'an unused expired magic link yields no callback credential and no session');
      console.log('PASS magic-link lifecycle: consumed inside its lifetime and unused after expiry are both denied without credentials');
    }
    if (process.env.LOCAL_MOUNTED_EMAIL_LINK === 'true') {
      const { createMountedEmailLinkFixture } = await import('./qualify-mounted-email-link.mjs');
      const verifyMountedOwner = process.env.LOCAL_MOUNTED_OWNER_STEPUP === 'true';
      mountedEmailLinkFixture = await createMountedEmailLinkFixture(api.address().port, { verifyMountedOwner });
      try {
        const address = `mounted-link-${randomUUID()}@identity.invalid`;
        const newIdentity = createIdentityAuth({
          supabase: newClient(), verificationUrl: callback, recoveryUrl: base + '/reset',
        });
        const mountedPassword = randomUUID() + 'F9!';
        const created = await newIdentity.signUp(address, mountedPassword);
        assertState(!created.error && created.data.user?.id, 'mounted fixture signup succeeds');
        const confirmationMail = await localMail([address], 'signup');
        const landed = await follow(confirmationMail.get(address));
        const verified = await newIdentity.exchangeCallbackCode(landed.searchParams.get('code') ?? '');
        assertState(!verified.error && verified.data.user?.id === created.data.user?.id, 'mounted fixture account is confirmed');
        const listed = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
        const previous = new Set((listed.messages ?? []).map(message => message.ID));
        const registrationEmail = `mounted-registration-${randomUUID()}@identity.invalid`;
        const registrationPassword = randomUUID() + 'W4!';
        // The pinned provider shares a per-account mail clock between
        // magic links and recovery. Use a separate confirmed fixture.
        const recoveryEmail = `mounted-recovery-${randomUUID()}@identity.invalid`;
        const recoveryPassword = randomUUID() + 'V7!';
        const replacementPassword = randomUUID() + 'Z8!';
        const recoverySignup = createIdentityAuth({
          supabase: newClient(), verificationUrl: callback, recoveryUrl: base + '/reset',
        });
        const recoveryCreated = await recoverySignup.signUp(recoveryEmail,recoveryPassword);
        const recoveryId = recoveryCreated.data.user?.id;
        assertState(!recoveryCreated.error && recoveryId, 'browser recovery fixture signup succeeds');
        const recoverySignupMail = await localMail([recoveryEmail],'signup');
        const recoveryConfirmed = await follow(recoverySignupMail.get(recoveryEmail));
        const recoveryVerified = await recoverySignup.exchangeCallbackCode(recoveryConfirmed.searchParams.get('code') ?? '');
        assertState(!recoveryVerified.error && recoveryVerified.data.user?.id===recoveryId,
          'browser recovery fixture account is confirmed');
        const recovery = {
          email:recoveryEmail,
          replacementPassword,
          capture: async () => (await localMail([recoveryEmail], 'recovery', base + '/reset')).get(recoveryEmail),
          priorSession: async () => {
            const previousClient = newClient();
            const previous = await previousClient.auth.signInWithPassword({email:recoveryEmail,password:recoveryPassword});
            assertState(!previous.error && previous.data.session?.user.id===recoveryId,
              'a separate session for the same disposable account exists before browser recovery');
            return async () => {
              const refreshed = await previousClient.auth.refreshSession(previous.data.session);
              assertState(refreshed.error && !refreshed.data.session,'the prior session cannot renew after browser recovery');
              const old = await newClient().auth.signInWithPassword({email:recoveryEmail,password:recoveryPassword});
              assertState(old.error && !old.data.session,'the old password no longer works');
              const newLogin = await newClient().auth.signInWithPassword({email:recoveryEmail,password:replacementPassword});
              assertState(!newLogin.error && newLogin.data.session?.user.id===recoveryId,
                'the new password signs in only the recovered disposable account');
            };
          },
        };
        await mountedEmailLinkFixture.run({ email: address, password: mountedPassword, authenticatorCode: fixtureAuthenticatorCode,
          recovery,
          registration: { email: registrationEmail, password: registrationPassword,
            grantSyntheticOwner: verifyMountedOwner ? async () => {
              // This capability never enters the browser; the role lives only in the disposable database.
              const signed = await newClient().auth.signInWithPassword({email:registrationEmail,password:registrationPassword});
              const user = signed.data?.user;
              assertState(!signed.error && user?.id && user.email === registrationEmail,
                'owner fixture identifies exactly the newly registered synthetic account');
              const granted = await get(base+'/rest/v1/identity_global_roles',{
                method:'POST',headers:{authorization:'Bearer '+process.env.LOCAL_PGRST_SERVICE_KEY,'content-type':'application/json'},
                body:JSON.stringify({user_id:user.id,role:'owner'}),
              });
              assertState(granted.ok,'the disposable database records the allowed synthetic owner');
              await granted.body?.cancel();
            } : undefined,
            capture: async () => (await localMail([registrationEmail], 'signup')).get(registrationEmail),
            recordSignIn: async () => {
              const response = await get(`http://127.0.0.1:${api.address().port}/auth/login`, {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ email: registrationEmail, password: registrationPassword }),
              });
              assertState(response.ok, 'disposable Identity API records a successful password sign-in');
              await response.body?.cancel();
            },
          },
          capture: async () => (await localMail([address], 'magiclink', linkCallback, undefined, previous)).get(address),
        });
        console.log('PASS mounted Identity email link: delivery control, exact callback, and same account');
        console.log('PASS mounted recorded sign-ins: empty scoped history, refresh with one successful API entry, then sign-out');
        console.log('PASS mounted signup onboarding: signed-out and pending controls, verified callback, account links, and sign-out');
        console.log('PASS browser session preference: unchanged default, selected tab reload, independent tab isolation, and sign-out');
      } finally { mountedEmailLinkFixture = undefined; }
    }

  } finally {
    api.closeAllConnections();
    await new Promise(resolve => api.close(resolve));
  }
}

async function qualifyBrowserPasskey() {
  const prepare = async () => {
    const identity = createIdentityAuth({
      supabase: createClient(base, 'synthetic-local-publishable-key', {
        auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
      }),
      verificationUrl: callback,
      recoveryUrl: base + '/reset',
    });
    const email = `passkey-${randomUUID()}@identity.invalid`;
    const password = randomUUID() + 'F9!';
    const signup = await identity.signUp(email, password);
    const userId = signup.data?.user?.id;
    assertState(!signup.error && userId, 'synthetic passkey account registered');
    const mail = await localMail([email], 'signup');
    const landing = await follow(mail.get(email));
    const confirm = await identity.exchangeCallbackCode(landing.searchParams.get('code') ?? '');
    assertState(!confirm.error && confirm.data.user?.id === userId, 'synthetic passkey account confirmed');
    return { email, password, userId };
  };
  const claimant = await prepare();
  const control = await prepare();
  const { qualifyPasskeyBrowser } = await import('./qualify-passkey-browser.mjs');
  const api = await openFixtureIdentityApi();
  try {
    await qualifyPasskeyBrowser({ claimant, control, identityApiPort: api.address().port,
      transport: process.env.LOCAL_BROWSER_PASSKEY_TRANSPORT ?? 'internal',
    });
  } finally {
    api.closeAllConnections();
    await new Promise(resolve => api.close(resolve));
  }
  console.log('PASS disposable browser passkey (' + (process.env.LOCAL_BROWSER_PASSKEY_TRANSPORT ?? 'internal') + '): SDK and mounted Identity enrollment, scoped inventory, cancellation with password fallback, same-account sign-in, and confirmed removal');
}

try {
  if (process.env.LOCAL_API_ACCESS_WINDOWS === 'true') {
    await qualifyIdentityAccessWindows();
  } else if (process.env.LOCAL_API_GUEST_BOUNDARY === 'true') {
    await qualifyGuestAccountBoundary();
  } else if (process.env.LOCAL_API_DENIAL_SIGNAL === 'true') {
    await qualifyPasswordDenialSignal();
  } else if (process.env.LOCAL_PROVIDER_CAPTCHA_REQUIRED === 'true') {
    await qualifyRequiredProviderCaptcha();
  } else if (process.env.LOCAL_MAGIC_LINK === 'true') {
    await qualifyMagicLink();
    await qualifyEmailOtp();
  } else if (process.env.LOCAL_BROWSER_PASSKEY === 'true') {
    await qualifyBrowserPasskey();
  } else if (process.env.LOCAL_SIGNUP_LINK_LIFECYCLE === 'true') {
    await qualifySignupLinkLifecycle();
  } else if (process.env.LOCAL_API_SOCIAL_UNLINK === 'true') {
    await qualifyApiSocialUnlink();
  } else if (process.env.LOCAL_API_ACCOUNT_STATE === 'true') {
    await qualifyApiAccountState();
  } else if (process.env.LOCAL_API_READINESS === 'true') {
    await qualifyApiReadiness();
  } else if (['access','access-modern'].includes(process.env.LOCAL_SESSION_EXPIRY)) {
    await qualifyApiAccessExpiry(process.env.LOCAL_SESSION_EXPIRY);
  } else if (['single','multiple'].includes(process.env.LOCAL_SESSION_EXPIRY)) {
    await qualifyConcurrentSessions(process.env.LOCAL_SESSION_EXPIRY);
  } else if (['timebox','idle'].includes(process.env.LOCAL_SESSION_EXPIRY)) {
    await qualifySessionExpiry(process.env.LOCAL_SESSION_EXPIRY);
  } else if (process.env.LOCAL_SIGNUP_ADMISSION !== 'true' && process.env.LOCAL_API_OWNER_WAITLIST !== 'true') {
    await oneOrder('old');
    await oneOrder('new');
  }
  if (process.env.LOCAL_EMAIL_OTP === 'true') await qualifyEmailOtp();
  if (process.env.LOCAL_BACKUP_TOTP === 'true') await qualifyBackupTotp();
  if (process.env.LOCAL_PASSWORD_STORAGE === 'true') await qualifyPasswordStorage();
  if (process.env.LOCAL_PASSWORD_RECOVERY === 'true') await qualifyPasswordRecovery();
  if (process.env.LOCAL_SIGNUP_DOMAINS === 'true' && process.env.LOCAL_API_OWNER_WAITLIST !== 'true') await qualifySignupDomains(process.env.LOCAL_SIGNUP_ADMISSION === 'true');
  if (process.env.LOCAL_SESSION_SCOPES === 'true') await qualifySessionScopes();
  // The dedicated tenant fixture needs its own ordinary request budget;
  // it must not drain or relax the same limiter via a second fixture.
  if (process.env.LOCAL_API_SESSIONS === 'true' && process.env.LOCAL_API_SUPPORT_VIEW !== 'true' && process.env.LOCAL_API_ACCESS_WINDOWS !== 'true' && process.env.LOCAL_API_TENANT !== 'true' && process.env.LOCAL_API_OWNER_SUSPENSION !== 'true' && process.env.LOCAL_API_OWNER_WAITLIST !== 'true' && process.env.LOCAL_BROWSER_PASSKEY !== 'true' && process.env.LOCAL_MAGIC_LINK !== 'true' && process.env.LOCAL_SERVICE_CREDENTIALS !== 'true' && process.env.LOCAL_API_READINESS !== 'true' && process.env.LOCAL_API_EXPORT !== 'true' && process.env.LOCAL_POLICY_RECEIPTS !== 'true' && process.env.LOCAL_API_ACCOUNT_STATE !== 'true' && process.env.LOCAL_API_SOCIAL_UNLINK !== 'true' && process.env.LOCAL_API_DENIAL_SIGNAL !== 'true' && process.env.LOCAL_API_GUEST_BOUNDARY !== 'true' && process.env.LOCAL_API_LOGOUT_SCOPES !== 'true' && process.env.LOCAL_REGISTRATION_PASSWORD_POLICY !== 'true' && !['access','access-modern','single','multiple'].includes(process.env.LOCAL_SESSION_EXPIRY)) await qualifyApiSessions();
  if (process.env.LOCAL_API_PASSWORD_CHANGE === 'true') await qualifyApiPasswordChange();
  if (process.env.LOCAL_POLICY_RECEIPTS === 'true') await qualifyPolicyReceipts();
  if (process.env.LOCAL_API_EXPORT === 'true') await qualifyApiExport();
  if (process.env.LOCAL_API_OWNER_STEPUP === 'true') await qualifyOwnerStepup();
  if (process.env.LOCAL_API_TENANT === 'true') await qualifyApiTenant();
  if (process.env.LOCAL_MANAGED_OAUTH === 'true') await qualifyManagedOAuth();
  if (process.env.LOCAL_API_DELETION === 'true') await qualifyApiDeletion();
  if (process.env.LOCAL_TESTLAB_CHECKOUT) await qualifyTestLabBoundary(process.env.LOCAL_TESTLAB_CHECKOUT);
  if (process.env.LOCAL_SERVICE_CREDENTIALS === 'true') await qualifyServiceCredentials();
  if (process.env.LOCAL_API_SIGNUP_RESEND === 'true') await qualifyApiSignupResend();
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
