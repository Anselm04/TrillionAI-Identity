import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { request } from 'node:http';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { createIdentityAuth } from '../src/identity-auth-client.ts';

// Enrollment, email, and the account itself are unique synthetic fixtures.
// Run only with scripts/qualify-email-change-loopback.sh.

const base = 'https://127.0.0.1:38444';
const callback = base + '/verified';
const get = (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
const server = createServer({key:readFileSync(process.env.LOCAL_KEY),cert:readFileSync(process.env.LOCAL_CERT)}, (req,res)=>{
  const url = new URL(req.url, callback);
  if (url.pathname === '/verified') {res.writeHead(200,{'cache-control':'no-store'});res.end('local qualification callback');return;}
  if (!url.pathname.startsWith('/auth/v1/')) {res.writeHead(404);res.end();return;}
  const upstream = request({hostname:'127.0.0.1',port:38881,path:req.url.slice('/auth/v1'.length),method:req.method,headers:req.headers}, reply=>{
    res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);
  });
  upstream.on('error',()=>{res.writeHead(502);res.end();});
  req.pipe(upstream);
});
await new Promise((resolve,reject)=>server.listen(38444,'127.0.0.1',resolve).once('error',reject));
const assertState = (v,label) => assert.ok(v,label);
const localMail = async (addresses,purpose) => {
    const urls = new Map();
    for(let i=0;i<60 && urls.size<addresses.length;i++){
      const listing = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
      for(const msg of listing.messages ?? []) {
        const address = msg.To?.[0]?.Address;
        if(!addresses.includes(address) || urls.has(address)) continue;
        const detail=await (await get(`http://127.0.0.1:38025/api/v1/message/${encodeURIComponent(msg.ID)}`)).json();
        const found=[...(detail.HTML??'').matchAll(/href="([^"]+)"/g)]
          .map((m)=>new URL(m[1].replaceAll('&amp;','&')))
          .filter((url)=>url.origin === base && !url.username && !url.password && url.pathname === '/auth/v1/verify' && url.searchParams.get('type') === purpose && url.searchParams.get('redirect_to') === callback);
        assertState(found.length === 1,'each synthetic inbox carries one provider verification link to the exact local callback');
        urls.set(address,found[0]);
      }
      if(urls.size<addresses.length) await sleep(200);
    }
    assertState(urls.size === addresses.length,'the expected synthetic inboxes receive provider verification links');
    return urls;
};
const follow = async url => {
  const reply=await get(url,{redirect:'manual'});
  assertState(reply.status===302 || reply.status===303,'provider returned a redirect');
  const destination=new URL(reply.headers.get('location'));
  assertState(!destination.username && !destination.password && destination.origin + destination.pathname === callback,'provider stayed on exact HTTPS callback');
  const landing=await get(destination,{redirect:'error'});
  assertState(landing.ok,'same-origin HTTPS callback served');
  return destination;
};
async function qualifyEmailOtp() {
  let step = 'start disposable Identity API';
  let api;
  try {
    Object.assign(process.env, {
      NODE_ENV: 'test', APP_URL: base, SUPABASE_URL: base,
      SUPABASE_PUBLISHABLE_KEY: 'synthetic-local-publishable-key',
      SUPABASE_SERVICE_ROLE_KEY: 'synthetic-unused-fixture-admin-key',
      IDENTITY_RATE_MODE: 'local', TRUST_PROXY_HOPS: '0',
    });
    const { app } = await import('../../backend/dist/server.js');
    await new Promise((resolve, reject) => {
      api = app.listen(0, '127.0.0.1', resolve).once('error', reject);
    });
    const apiUrl = `http://127.0.0.1:${api.address().port}`;
    const makeClient = () => createClient(base, 'synthetic-local-publishable-key', {
      auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false },
    });
    const registered = makeClient();
    const flow = createIdentityAuth({ supabase: registered, verificationUrl: callback, recoveryUrl: base + '/reset' });
    const email = `otp-${randomUUID()}@identity.invalid`;
    const unknown = `absent-${randomUUID()}@identity.invalid`;
    step = 'register and confirm a synthetic account';
    const signup = await flow.signUp(email,randomUUID() + 'R5!');
    assertState(!signup.error && signup.data.user?.id, 'synthetic registration succeeds');
    const mail = await localMail([email], 'signup');
    const verify = await follow(mail.get(email));
    const confirmation = await flow.exchangeCallbackCode(verify.searchParams.get('code') ?? '');
    assertState(!confirmation.error && confirmation.data.user?.id === signup.data.user.id, 'synthetic registration is confirmed');
    step = 'send OTP through the actual Identity API';
    const send = address => get(apiUrl+'/auth/passwordless/email', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: address }),
    });
    const existingReply = await send(email);
    const absentReply = await send(unknown);
    assertState(existingReply.status === 202 && absentReply.status === 202, 'both responses are neutral 202');
    assertState(await existingReply.text() === await absentReply.text(), 'responses do not disclose account presence');
    step = 'capture the numeric OTP only for the existing account';
    let numeric;
    for (let i=0; i<30 && !numeric; i++) {
      const inbox = await (await get('http://127.0.0.1:38025/api/v1/messages')).json();
      assertState(!inbox.messages.some(msg => msg.To?.some(to => to.Address === unknown)), 'unknown account receives no mail');
      for (const msg of inbox.messages.filter(row => row.To?.some(to => to.Address === email))) {
        const detail = await (await get(`http://127.0.0.1:38025/api/v1/message/${encodeURIComponent(msg.ID)}`)).json();
        numeric ??= /Local fixture sign-in code: <strong>([0-9]{6,10})<\/strong>/.exec(detail.HTML ?? '')?.[1];
      }
      if (!numeric) await sleep(200);
    }
    assertState(numeric, 'local existing account receives a numeric OTP');
    step = 'redeem via the same provider SDK contract as the existing UI';
    const signedOut = makeClient();
    assertState(!(await signedOut.auth.getSession()).data.session, 'request alone did not create a session in the browser client');
    const result = await signedOut.auth.verifyOtp({ email, token: numeric, type: 'email' });
    assertState(!result.error && result.data.session && result.data.user?.id === signup.data.user.id, 'numeric OTP signs in the same verified account');
    console.log('PASS numeric email OTP via actual Identity API and provider: neutral for unregistered address, mail only for existing account, same principal signed in');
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
    const password = randomUUID() + 'F9!';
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
    console.log(`PASS ${first}-address-first: separate synthetic mail, unchanged after first, verified new address on same principal after second + SDK exchange`);
  } catch (error) {
    console.error(`FAIL ${first}-address-first at ${step}: ${error instanceof assert.AssertionError ? error.message : 'request failed'}`);
    process.exitCode=1;
  }
};
try { await oneOrder('old'); await oneOrder('new'); if (process.env.LOCAL_EMAIL_OTP === 'true') await qualifyEmailOtp(); } finally {server.closeAllConnections(); await new Promise(r=>server.close(r));}
