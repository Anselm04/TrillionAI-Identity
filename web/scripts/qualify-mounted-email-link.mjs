import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const SITE = 'https://127.0.0.1:38444';

export async function createMountedEmailLinkFixture(identityApiPort, { verifyMountedOwner = false } = {}) {
  assert.ok(Number.isInteger(identityApiPort) && identityApiPort > 0 && identityApiPort <= 65535);
  const tools = process.env.PLAYWRIGHT_CORE_DIR ?? '';
  const executablePath = process.env.CHROME_BIN ?? '';
  assert.ok(isAbsolute(tools) && isAbsolute(executablePath));
  const packageInfo = JSON.parse(readFileSync(join(tools, 'package.json'), 'utf8'));
  assert.equal(packageInfo.name, 'playwright-core');
  assert.equal(packageInfo.version, '1.57.0');
  const { chromium } = await import(pathToFileURL(join(tools, 'index.mjs')));
  const { outputFiles: [app] } = await build({
    entryPoints: [fileURLToPath(new URL('./passkey-browser-app-entry.tsx', import.meta.url))],
    bundle: true, write: false, platform: 'browser', target: 'chrome120',
    jsx: 'automatic', logLevel: 'silent',
    define: {
      'import.meta.env': JSON.stringify({
        DEV: true, VITE_SUPABASE_URL: SITE, VITE_SUPABASE_PUBLISHABLE_KEY: 'synthetic-local-publishable-key',
        VITE_IDENTITY_API_URL: SITE, VITE_IDENTITY_EMAIL_LINK_SIGN_IN: 'true',
      }),
    },
  });
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'",
    'cache-control': 'no-store',
  };
  return {
    serve(req, res, url) {
      if (url.origin !== SITE || req.headers.host !== '127.0.0.1:38444') return false;
      if (req.method === 'GET' && (['/', '/sign-in/link', '/verified', '/reset'].includes(url.pathname))) {
        res.writeHead(200, headers)
          .end('<!doctype html><meta charset="utf-8"><div id="root"></div><script defer src="/app.js"></script>');
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/app.js') {
        res.writeHead(200, { 'content-type': 'application/javascript', 'cache-control': 'no-store' }).end(app.contents);
        return true;
      }
      if ((req.method === 'POST' && ['/auth/passwordless/link','/auth/logout'].includes(url.pathname)) ||
          (req.method === 'GET' && (url.pathname === '/me' || url.pathname === '/account/recorded-password-sign-ins' ||
            (verifyMountedOwner && url.pathname === '/owner/ping'))) ||
          (['GET','PATCH'].includes(req.method) && ['/account/communication-preferences','/account/profile'].includes(url.pathname))) {
        const upstream = request({
          hostname: '127.0.0.1', port: identityApiPort, path: url.pathname,
          method: req.method, headers: req.headers,
        }, reply => {
          res.writeHead(reply.statusCode, reply.headers);
          reply.pipe(res);
        });
        upstream.on('error', () => res.writeHead(502).end());
        req.pipe(upstream);
        return true;
      }
      return false;
    },
    async run({ email, password, capture, registration, recovery, authenticatorCode }) {
      assert.ok(email.endsWith('@identity.invalid'));
      // Trust only the fixture's certificate in this disposable browser home.
      const home = process.env.HOME;
      const cert = process.env.LOCAL_CERT;
      assert.ok(isAbsolute(home) && isAbsolute(cert) && cert === join(home, 'cert.pem'));
      const db = join(home, '.pki', 'nssdb');
      mkdirSync(db, { recursive: true, mode: 0o700 });
      const browserEnv = { PATH: process.env.PATH, HOME: home };
      execFileSync('certutil', ['-N', '-d', 'sql:' + db, '--empty-password'], { env: browserEnv, stdio: 'ignore' });
      execFileSync('certutil', ['-A', '-d', 'sql:' + db, '-n', 'Disposable Identity', '-t', 'C,,', '-i', cert],
        { env: browserEnv, stdio: 'ignore' });
      const browser = await chromium.launch({
        executablePath, chromiumSandbox: true, env: browserEnv, timeout: 15_000,
        args: ['--disable-background-networking', '--disable-component-update', '--disable-sync',
          '--no-first-run', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
      });
      try {
        const context = await browser.newContext({ serviceWorkers: 'block' });
        let offOriginRequests = 0;
        let offOriginViolations = 0;
        const cookieHeaders = [];
        context.on('response', response => cookieHeaders.push(
          response.headerValues('set-cookie').then(values => values.length),
        ));
        await context.exposeBinding('recordIdentityExternalPolicyViolation', () => { offOriginViolations++; });
        await context.addInitScript(({site}) => {
          document.addEventListener('securitypolicyviolation', event => {
            const url = URL.canParse(event.blockedURI) ? new URL(event.blockedURI) : null;
            if (url && ['http:', 'https:'].includes(url.protocol) && url.origin !== site) {
              void globalThis.recordIdentityExternalPolicyViolation();
            }
          });
        }, {site:SITE});
        await context.route('**/*', route => {
          if (new URL(route.request().url()).origin === SITE) return route.continue();
          offOriginRequests++;
          return route.abort();
        });
        const page = await context.newPage();
        page.setDefaultTimeout(10_000);
        await page.goto(SITE);
        // Tab from a focused form control; Enter removes the form-local
        // trigger, so the replacement must receive keyboard focus.
        assert.equal(await page.locator('#login-email').getAttribute('name'), 'username');
        assert.equal(await page.locator('#login-email').getAttribute('autocomplete'), 'username');
        assert.equal(await page.locator('input[autocomplete="current-password"]').getAttribute('name'), 'password');
        await page.locator('#login-email').focus();
        await page.keyboard.press('Tab');
        assert.ok(await page.locator('input[autocomplete="current-password"]').evaluate(el => el === document.activeElement));
        await page.keyboard.press('Tab');
        const reveal = page.getByRole('button', { name: 'Show password', exact: true });
        assert.ok(await reveal.evaluate(el => el === document.activeElement));
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        const forgot = page.getByRole('button', { name: 'Forgot your password?', exact: true });
        assert.ok(await forgot.evaluate(el => el === document.activeElement));
        await page.keyboard.press('Enter');
        const formEmail = page.getByLabel('Email', { exact: true });
        await formEmail.waitFor();
        const recoveryHeading = page.getByRole('heading', { name: 'Reset your password', exact: true });
        assert.equal(await recoveryHeading.count(), 1, 'recovery form has a distinct heading');
        await page.waitForFunction(() => document.activeElement?.textContent === 'Reset your password', null, {timeout: 1500});
        await page.keyboard.press('Tab');
        assert.ok(await formEmail.evaluate(el => el === document.activeElement), 'next Tab enters the replacement form');

        const nav = page.getByRole('navigation', { name: 'Account authentication' });
        const signInControl = nav.getByRole('button', { name: 'Sign in', exact: true });
        await signInControl.focus();
        await page.keyboard.press('Enter');
        const loginEmail = page.locator('#login-email');
        await loginEmail.waitFor();
        assert.ok(await signInControl.evaluate(el => el === document.activeElement), 'surviving navigation retains focus');
        await page.locator('form').getByRole('button', {name:'Create account',exact:true}).focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.activeElement?.textContent === 'Create a new account', null, {timeout: 1500});
        assert.equal(await page.locator('#signup-email').getAttribute('type'), 'email');
        assert.equal(await page.locator('#signup-email').getAttribute('autocomplete'), 'username');
        assert.equal(await page.locator('input[autocomplete="new-password"]').count(), 2);
        assert.equal(await page.locator('input[name="confirm-password"]').getAttribute('autocomplete'), 'new-password');
        assert.equal(await page.locator('input[autocomplete="current-password"]').count(), 0);
        console.log('PASS mounted credential hints distinguish the identifier, current password, and new password');
        await page.getByRole('button', {name:'Already have an account? Sign in',exact:true}).focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.activeElement?.textContent === 'Sign in', null, {timeout: 1500});
        await page.keyboard.press('Tab');
        // The reference app puts its optional session setting before the
        // form; programmatic heading focus keeps subsequent Tab in the form.
        assert.ok(await loginEmail.evaluate(el => el === document.activeElement));
        console.log('PASS mounted keyboard focus: form-local transitions focus the new heading; persistent navigation retains focus');
        const preference = page.getByRole('checkbox', { name: 'Keep me signed in', exact: true });
        await preference.waitFor();
        assert.ok(await preference.isChecked(), 'existing shared-session default is preserved');
        const reloaded = page.waitForEvent('framenavigated', {
          predicate: frame => frame === page.mainFrame(), timeout: 10_000,
        });
        await preference.uncheck();
        await reloaded;
        await preference.waitFor();
        assert.equal(await preference.isChecked(), false, 'explicit tab preference survives settings reload');
        const linkStatus = page.getByRole('region', {name:'Email link sign-in',exact:true}).getByRole('status');
        await linkStatus.waitFor({state:'attached'});
        const initialStatusNode = await linkStatus.elementHandle();
        assert.equal(await linkStatus.textContent(), '', 'the status region exists before submission');
        assert.equal(await linkStatus.getAttribute('aria-atomic'), 'true');
        await page.getByLabel('Email for sign-in link', { exact: true }).fill(email);
        await page.getByRole('button', { name: 'Send sign-in link', exact: true }).click();
        await linkStatus.getByText('If eligible, check your email. Open the link in this same browser.', { exact: true }).waitFor();
        assert.ok(await linkStatus.evaluate((node, before) => node === before, initialStatusNode),
          'the original live region receives the update');
        await initialStatusNode.dispose();
        console.log('PASS mounted Identity live region is present before the email-link receipt and updated in place');
        const link = await capture();
        assert.ok(link instanceof URL && link.origin === SITE && link.pathname === '/auth/v1/verify');
        try { await page.goto(link.href); }
        catch { throw new Error('Disposable link navigation did not reach the callback'); }
        await page.getByText('Signed in as ' + email, { exact: true }).waitFor();
        assert.equal(await page.getByRole('heading',{name:'Request to join an organisation',exact:true}).count(),0,
          'reference domain intake is off unless explicitly enabled');
        const callback = new URL(page.url());
        assert.equal(callback.origin, SITE);
        assert.equal(callback.pathname, '/sign-in/link');
        assert.equal(callback.search, '', 'SDK removes the one-time callback code from navigation');
        assert.equal(callback.hash, '');

        page.once('dialog',dialog=>dialog.accept());
        const othersReceipt = page.waitForResponse(response =>
          new URL(response.url()).pathname==='/auth/logout' && response.request().method()==='POST');
        await page.getByRole('button',{name:'Sign out other devices',exact:true}).click();
        const providerReceipt = await othersReceipt;
        assert.deepEqual(providerReceipt.request().postDataJSON(),{scope:'others'});
        assert.ok(providerReceipt.ok(),'audited Identity API confirms other-session scope');
        await page.getByText('Other sessions signed out. This session remains active.',{exact:true}).waitFor();
        assert.equal(await page.getByText('Signed in as '+email,{exact:true}).count(),1);
        console.log('PASS mounted web sign-out confirms other-session scope through Identity without signing out this tab');

        const profilePath = SITE+'/account/profile';
        const profileName = page.getByRole('textbox',{name:'Display name',exact:true});
        const saveProfile = page.getByRole('button',{name:'Save profile',exact:true});
        const displayName = 'Māia < Studio > & Co.';
        const profileStatus = page.getByRole('region',{name:'Profile',exact:true}).getByRole('status');
        assert.equal(await profileStatus.count(),1,'profile status region already exists');
        await profileStatus.evaluate(node=>{node.dataset.identityStatusProbe='original';});
        await profileName.fill(displayName);
        await page.route(profilePath,route=>route.continue({
          postData:JSON.stringify({display_name:displayName,locale:'en-NZ'}),
        }),{times:1});
        const rejected = page.waitForResponse(response =>
          response.url()===profilePath && response.request().method()==='PATCH');
        await saveProfile.click();
        assert.equal((await rejected).status(),400,'unsupported profile fields reject the whole edit');
        await profileStatus.getByText('Could not save your profile. Please retry.',{exact:true}).waitFor();
        assert.equal(await profileStatus.getAttribute('data-identity-status-probe'),'original');
        const storedAfterRejection = page.waitForResponse(response =>
          response.url()===profilePath && response.request().method()==='GET');
        await page.reload();
        assert.deepEqual(await (await storedAfterRejection).json(),{display_name:''});
        await profileName.fill(displayName);
        await saveProfile.click();
        await page.getByText('Profile saved.',{exact:true}).waitFor();
        const storedLiteral = page.waitForResponse(response =>
          response.url()===profilePath && response.request().method()==='GET');
        await page.reload();
        assert.deepEqual(await (await storedLiteral).json(),{display_name:displayName});
        await profileName.evaluate((input,expected)=>new Promise((resolve,reject)=>{
          const stop=Date.now()+5000;
          function check(){
            if(input.value===expected && input.getAttribute('type')===null)return resolve();
            if(Date.now()>stop)return reject(new Error('Profile must be rendered as an input value'));
            requestAnimationFrame(check);
          }
          check();
        }),displayName);
        await profileName.fill('Separate edit');
        await page.route(profilePath, async route=>{
          assert.equal(route.request().method(),'PATCH');
          await route.fulfill({status:200,json:{message:'Profile saved',display_name:'Different name'}});
        },{times:1});
        await saveProfile.click();
        await page.getByText('The change could not be confirmed. Reload to see your saved profile.',{exact:true}).waitFor();
        assert.equal(await saveProfile.isDisabled(),true);
        assert.equal(await profileName.isDisabled(),true);
        const confirmedProfile = page.waitForResponse(response =>
          response.url()===profilePath && response.request().method()==='GET');
        await page.getByRole('button',{name:'Retry profile load',exact:true}).click();
        assert.deepEqual(await (await confirmedProfile).json(),{display_name:displayName});
        console.log('PASS mounted profile: reject unknown fields, persist literal name, and reload after an incorrect save receipt');

        const updates = page.getByRole('checkbox', {name:'Optional account email updates',exact:true});
        const savePreference = page.getByRole('button', {name:'Save communication preference',exact:true});
        const preferenceStatus = page.getByRole('region',{name:'Communication preferences',exact:true}).getByRole('status');
        const savedNotice = preferenceStatus.getByText('Communication preference saved.', {exact:true});
        const preferencePath = '/account/communication-preferences';
        let mutations = 0;
        page.on('request', request => {
          if (new URL(request.url()).pathname === preferencePath && request.method() === 'PATCH') mutations++;
        });
        await updates.waitFor();
        assert.equal(await updates.isChecked(), false, 'no account is opted in by default');
        assert.equal(await preferenceStatus.count(),1,'preference status region already exists');
        await preferenceStatus.evaluate(node=>{node.dataset.identityStatusProbe='original';});
        assert.equal(await savePreference.isEnabled(), false, 'there is nothing to save before changing the choice');
        await updates.check();
        assert.equal(mutations, 0, 'toggling alone never submits consent');
        await savePreference.click();
        await savedNotice.waitFor();
        assert.equal(mutations, 1, 'one explicit save sends one write');
        assert.equal(await preferenceStatus.getAttribute('data-identity-status-probe'),'original');
        await page.reload();
        await updates.waitFor();
        assert.equal(await updates.isChecked(), true, 'confirmed opt-in survives reload');
        await updates.uncheck();
        assert.equal(mutations, 1, 'editing opt-out does not write until saved');
        await savePreference.click();
        await savedNotice.waitFor();
        assert.equal(mutations, 2, 'explicit opt-out sends one more write');
        await page.reload();
        await updates.waitFor();
        assert.equal(await updates.isChecked(), false, 'confirmed opt-out survives reload');
        await page.route(SITE+preferencePath, route => route.fulfill({
          status:503, contentType:'application/json', body:'{"error":"disposable_write_uncertain"}',
        }), {times:1});
        await updates.check();
        await savePreference.click();
        const reloadPreference = page.getByRole('button', {name:'Reload communication preferences',exact:true});
        await reloadPreference.waitFor();
        assert.equal(await updates.count(), 0, 'an unconfirmed write hides the stale control');
        assert.equal(await savedNotice.count(), 0, 'an unconfirmed write never reports saved');
        await reloadPreference.click();
        await updates.waitFor();
        assert.equal(await updates.isChecked(), false, 'reloading reads the stored value, not the draft');
        console.log('PASS mounted web preferences: explicit save, durable opt-in/out, and uncertain writes require reload');

        const otherTab = await context.newPage();
        try {
          await otherTab.goto(SITE);
          const otherPreference = otherTab.getByRole('checkbox', { name: 'Keep me signed in', exact: true });
          await otherPreference.waitFor();
          assert.ok(await otherPreference.isChecked(), 'ordinary new tab keeps independent default');
          assert.equal(await otherTab.getByText('Signed in as ' + email, { exact: true }).count(), 0,
            'tab session does not sign the independent tab in');
        } finally { await otherTab.close(); }
        await page.reload();
        await page.getByText('Signed in as ' + email, { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Sign out', exact: true }).click();
        await page.getByRole('button', { name: 'Send sign-in link', exact: true }).waitFor();
        await page.reload();
        await page.getByRole('button', { name: 'Send sign-in link', exact: true }).waitFor();

        assert.ok(registration.email.endsWith('@identity.invalid'));
        const welcome = page.getByRole('heading', { name: 'Welcome to TrillionAI Identity', exact: true });
        await page.goto(SITE + '/verified');
        await page.getByRole('heading', { name: 'Verify your email', exact: true }).waitFor();
        assert.equal(await welcome.count(), 0, 'a direct unsigned visit never claims verification');
        await page.getByRole('link', { name: 'Back to sign in', exact: true }).click();
        await page.getByRole('navigation', { name: 'Account authentication' })
          .getByRole('button', { name: 'Create account', exact: true }).click();
        await page.getByLabel('Email', { exact: true }).fill(registration.email);
        await page.locator('input[autocomplete="new-password"]').nth(0).fill(registration.password);
        await page.locator('input[autocomplete="new-password"]').nth(1).fill(registration.password);
        await page.getByRole('button', { name: 'Sign up', exact: true }).click();
        await page.getByRole('heading', { name: 'Check your email', exact: true }).waitFor();
        assert.equal(await welcome.count(), 0, 'pending signup is not verified');
        const confirmation = await registration.capture();
        assert.ok(confirmation instanceof URL && confirmation.origin === SITE && confirmation.pathname === '/auth/v1/verify');
        await page.route(SITE + '/me', route => route.fulfill({
          status: 503, contentType: 'application/json', body: '{"error":"Disposable account check unavailable."}',
        }), { times: 1 });
        try { await page.goto(confirmation.href); }
        catch { throw new Error('Disposable signup confirmation did not reach its callback'); }
        await page.getByText('Disposable account check unavailable.', { exact: true }).waitFor();
        assert.equal(await welcome.count(), 0, 'a provider session alone is not enough when account access is unconfirmed');
        await page.getByRole('button', { name: 'Retry', exact: true }).click();
        await page.getByText('Signed in as ' + registration.email, { exact: true }).waitFor();
        await updates.waitFor();
        assert.equal(await updates.isChecked(), false, 'the second account loads its own default');
        await welcome.waitFor();
        const confirmed = new URL(page.url());
        assert.equal(confirmed.pathname, '/verified');
        assert.equal(confirmed.search, '', 'the SDK removes the verification code');
        assert.equal(confirmed.hash, '');
        await page.getByRole('link', { name: 'Review account security', exact: true }).click();
        assert.equal(new URL(page.url()).hash, '#account-security');
        await page.getByRole('heading', { name: 'Account security', exact: true }).waitFor();
        await page.getByRole('link', { name: 'Review active sessions', exact: true }).click();
        assert.equal(new URL(page.url()).hash, '#session-management');
        await page.getByRole('heading', { name: 'Session management', exact: true }).waitFor();
        const history = page.getByRole('region', { name: 'Recorded password sign-ins', exact: true });
        const historyStatus = history.getByRole('status');
        assert.equal(await historyStatus.count(),1,'history live region is present before the first request');
        assert.equal(await historyStatus.textContent(),'');
        await historyStatus.evaluate(node=>{node.dataset.identityStatusProbe='original';});
        await history.getByRole('button', { name: 'View recorded sign-ins', exact: true }).click();
        await history.getByText('No sign-ins were recorded from this source in the last 30 days.', { exact: true }).waitFor();
        await registration.recordSignIn();
        await history.getByRole('button', { name: 'View recorded sign-ins', exact: true }).click();
        await history.locator('time').waitFor();
        assert.equal(await history.locator('time').count(), 1, 'only the completed Identity API password sign-in is shown');
        await historyStatus.getByText('1 recorded sign-in loaded.',{exact:true}).waitFor();
        assert.equal(await historyStatus.getAttribute('data-identity-status-probe'),'original');
        await page.route(SITE+'/account/recorded-password-sign-ins', route =>
          route.fulfill({status:503,json:{error:'recorded_sign_ins_unavailable'}}),{times:1});
        await history.getByRole('button', { name: 'View recorded sign-ins', exact: true }).click();
        await historyStatus.getByText('Recorded sign-ins couldn’t be loaded. Try again.',{exact:true}).waitFor();
        assert.equal(await historyStatus.getAttribute('data-identity-status-probe'),'original');
        assert.equal(await history.locator('time').count(),0,'unavailable refresh removes stale dates');
        assert.equal(await history.getByText('No sign-ins were recorded from this source in the last 30 days.',{exact:true}).count(),0,
          'unavailable history is not presented as empty');
        await history.getByRole('button', { name: 'View recorded sign-ins', exact: true }).click();
        await history.locator('time').waitFor();
        await page.route(SITE+'/account/recorded-password-sign-ins', route =>
          route.fulfill({status:206,json:{source:'identity_api_password',days:30,entries:[]}}),{times:1});
        await history.getByRole('button', { name: 'View recorded sign-ins', exact: true }).click();
        await historyStatus.getByText('Recorded sign-ins couldn’t be loaded. Try again.',{exact:true}).waitFor();
        assert.equal(await history.locator('time').count(),0,'partial refresh removes previously displayed dates');
        assert.equal(await history.getByText('No sign-ins were recorded from this source in the last 30 days.',{exact:true}).count(),0);
        await history.getByRole('button', { name: 'View recorded sign-ins', exact: true }).click();
        await history.locator('time').waitFor();
        await page.getByRole('button', { name: 'Sign out', exact: true }).click();
        await page.getByRole('heading', { name: 'Verify your email', exact: true }).waitFor();
        assert.equal(await history.count(), 0, 'sign-out removes the account history');
        assert.equal(await updates.count(), 0, 'sign-out removes private preferences');
        assert.equal(await welcome.count(), 0, 'sign-out removes the verified-account panel');

        const isolated = await context.newPage();
        const sharedPrimary = await context.newPage();
        const sharedPeer = await context.newPage();
        for (const tab of [isolated, sharedPrimary, sharedPeer]) {
          tab.setDefaultTimeout(10_000);
          await tab.goto(SITE);
          await tab.locator('#login-email').waitFor();
        }
        const isolatedMode = isolated.getByRole('checkbox', { name: 'Keep me signed in', exact: true });
        const isolatedNavigation = isolated.waitForEvent('framenavigated', { predicate: frame => frame === isolated.mainFrame() });
        await isolatedMode.uncheck();
        await isolatedNavigation;
        assert.equal(await isolatedMode.isChecked(), false);
        const signedInAs = (tab, address) => tab.getByText('Signed in as ' + address, { exact: true });
        async function signIn(tab, address, secret) {
          await tab.locator('#login-email').fill(address);
          await tab.locator('input[autocomplete="current-password"]').fill(secret);
          await tab.locator('button[type="submit"]').filter({ hasText: /^Sign in$/ }).click();
          await signedInAs(tab, address).waitFor();
        }
        await signIn(isolated, email, password);
        assert.equal(await signedInAs(sharedPeer, email).count(), 0, 'private login does not reach an already open shared tab');

        let peerNavigations = 0;
        sharedPeer.on('framenavigated', frame => { if (frame === sharedPeer.mainFrame()) peerNavigations++; });
        await signIn(sharedPrimary, registration.email, registration.password);
        await signedInAs(sharedPeer, registration.email).waitFor();
        await sharedPeer.getByRole('checkbox', { name: 'Optional account email updates', exact: true }).waitFor();
        assert.equal(await signedInAs(isolated, registration.email).count(), 0, 'shared sign-in cannot switch an isolated tab');
        await signedInAs(isolated, email).waitFor();
        await sharedPrimary.getByRole('button', { name: 'Sign out', exact: true }).click();
        await sharedPeer.locator('#login-email').waitFor();
        assert.equal(await sharedPeer.getByRole('checkbox', { name: 'Optional account email updates', exact: true }).count(), 0,
          'account controls disappear from the already open peer on shared sign-out');
        assert.equal(await signedInAs(sharedPeer, registration.email).count(), 0);
        assert.equal(peerNavigations, 0, 'shared updates do not require a reload');
        await isolated.reload();
        await signedInAs(isolated, email).waitFor();
        await isolated.getByRole('button', { name: 'Sign out', exact: true }).click();
        await isolated.locator('#login-email').waitFor();
        console.log('PASS mounted multi-tab session sync: shared sign-in and sign-out without reload, isolated account unchanged');

        // A fresh password session for an enrolled account must not mount
        // protected components, including in the already open peer tab.
        await signIn(sharedPrimary, registration.email, registration.password);
        await sharedPrimary.getByRole('button', {name:'Enable authenticator MFA',exact:true}).click();
        const setup = sharedPrimary.locator('form').filter({
          has: sharedPrimary.getByRole('button', {name:'Confirm MFA',exact:true}),
        });
        await setup.locator('code').waitFor();
        const secret = await setup.locator('code').textContent();
        assert.ok(typeof secret==='string' && secret.length>0, 'disposable authenticator secret is available');
        const initialPeriod = Math.floor(Date.now()/30_000);
        await setup.getByLabel('Six-digit code', {exact:true}).fill(authenticatorCode(secret,initialPeriod));
        await setup.getByRole('button',{name:'Confirm MFA',exact:true}).click();
        await sharedPrimary.getByText('1 verified authenticator enrolled',{exact:true}).waitFor();
        await sharedPrimary.getByRole('button',{name:'Sign out',exact:true}).click();
        await sharedPeer.locator('#login-email').waitFor();
        await sharedPrimary.bringToFront();
        await sharedPrimary.locator('#login-email').fill(registration.email);
        await sharedPrimary.locator('input[autocomplete="current-password"]').fill(registration.password);
        await sharedPrimary.locator('input[autocomplete="current-password"]').press('Enter');
        const mfaHeading = tab => tab.getByRole('heading',{name:'Two-step verification required',exact:true});
        const privateControl = tab => tab.getByRole('heading',{name:'Session management',exact:true});
        await mfaHeading(sharedPrimary).waitFor();
        await mfaHeading(sharedPeer).waitFor();
        await sharedPrimary.waitForFunction(() => document.activeElement?.textContent === 'Two-step verification required',
          undefined,{timeout:3000});
        assert.equal(await mfaHeading(sharedPeer).evaluate(node => node === document.activeElement),false,
          'passive tab synchronization does not move focus to the challenge');
        await sharedPrimary.keyboard.press('Tab');
        assert.equal(await sharedPrimary.getByLabel('Six-digit authenticator code',{exact:true})
          .evaluate(node => node === document.activeElement),true,'Tab from challenge heading reaches the authenticator code');
        assert.equal(await privateControl(sharedPrimary).count(),0,'password-only session hides private controls');
        assert.equal(await privateControl(sharedPeer).count(),0,'password-only peer hides private controls');
        assert.equal(await signedInAs(sharedPrimary,registration.email).count(),0);
        await new Promise(resolve=>setTimeout(resolve,Math.max(0,(initialPeriod+1)*30_000-Date.now()+300)));
        const verifiedPeriod = Math.floor(Date.now()/30_000);
        await sharedPrimary.getByLabel('Six-digit authenticator code',{exact:true})
          .fill(authenticatorCode(secret,verifiedPeriod));
        await sharedPrimary.getByRole('button',{name:'Verify',exact:true}).click();
        await privateControl(sharedPrimary).waitFor();
        await signedInAs(sharedPrimary,registration.email).waitFor();
        if (verifyMountedOwner) {
          const ownerHeading = sharedPrimary.getByRole('heading',{name:'Private owner verification',exact:true});
          assert.equal(await ownerHeading.count(),0,'a verified customer does not see the owner form');
          assert.equal(typeof registration.grantSyntheticOwner,'function');
          await registration.grantSyntheticOwner();
          await sharedPrimary.reload();
          await ownerHeading.waitFor();
          await new Promise(resolve=>setTimeout(resolve,Math.max(0,(verifiedPeriod+1)*30_000-Date.now()+300)));
          await sharedPrimary.getByLabel('Fresh six-digit code',{exact:true})
            .fill(authenticatorCode(secret,Math.floor(Date.now()/30_000)));
          const ownerReply = sharedPrimary.waitForResponse(response =>
            response.url()===SITE+'/owner/ping' && response.request().method()==='GET');
          await sharedPrimary.getByRole('button',{name:'Verify private owner access',exact:true}).click();
          const confirmed = await ownerReply;
          assert.equal(confirmed.status(),200);
          assert.deepEqual(await confirmed.json(),{ok:true});
          await sharedPrimary.getByText('Owner MFA verified. Server-side privileged access is active for this session.',{exact:true}).waitFor();
          console.log('PASS mounted owner confirmation: genuine fresh TOTP, exact server receipt, and no owner form for ordinary customer');
        }
        await sharedPrimary.getByRole('button',{name:'Sign out',exact:true}).click();
        await sharedPrimary.locator('#login-email').waitFor();
        await sharedPeer.locator('#login-email').waitFor();
        assert.equal(await privateControl(sharedPrimary).count(),0);
        assert.equal(await privateControl(sharedPeer).count(),0);
        console.log('PASS mounted protected pages: password-only MFA session hides controls, verified authenticator opens them, sign-out clears both tabs');

        const meReply = sharedPrimary.waitForResponse(response =>
          response.url() === SITE+'/me' && response.ok());
        await signIn(sharedPrimary,email,password);
        const {id:exportSubject} = await (await meReply).json();
        assert.match(exportSubject,/^[0-9a-f-]{36}$/i);
        await signedInAs(sharedPeer,email).waitFor();
        const exportButton = sharedPrimary.getByRole('button',{name:'Export Identity data',exact:true});
        const exportPath = SITE+'/account/export';
        const exportFixture = { account:{id:exportSubject}, app:{}, profile:{},
          communication_preferences:{optional_email_updates:false}, memberships:[], policy_receipts:[],
          export_scope:{account_records:'identity',additional_records:'not_configured',product_coverage:'not_verified'} };
        let intercepted, finishResponse;
        const arrived = new Promise(resolve=>{intercepted=resolve;});
        const release = new Promise(resolve=>{finishResponse=resolve;});
        let exportedFiles = 0;
        sharedPrimary.on('download',()=>exportedFiles++);
        await sharedPrimary.route(exportPath,async route=>{
          intercepted();
          await release;
          await route.fulfill({status:200,contentType:'application/json',json:exportFixture});
        },{times:1});
        await sharedPrimary.getByText('This export contains Identity account records and any configured additions.', {exact:false}).waitFor();
        await exportButton.click();
        await arrived;
        // The primary has an outstanding operation; an independent shared
        // tab signs out the same account while the API response is still held.
        await sharedPeer.getByRole('button',{name:'Sign out',exact:true}).click();
        await sharedPrimary.locator('#login-email').waitFor();
        const heldResponse = sharedPrimary.waitForResponse(response=>response.url()===exportPath);
        finishResponse();
        await heldResponse;
        await sharedPrimary.evaluate(()=>new Promise(resolve=>setTimeout(resolve,100)));
        assert.equal(exportedFiles,0,'a response arriving after sign-out must never download');

        await signIn(sharedPrimary,email,password);
        const wrongSubject = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        assert.notEqual(exportSubject, wrongSubject);
        for (const payload of [{}, {...exportFixture, account:{id:wrongSubject}}]) {
          await sharedPrimary.route(exportPath,route=>route.fulfill({
            status:200,contentType:'application/json',json:payload,
          }),{times:1});
          await exportButton.click();
          await sharedPrimary.getByText('Identity could not verify this export. No file was downloaded.',{exact:true}).waitFor();
          assert.equal(exportedFiles,0,'invalid or wrong-subject response must never download');
        }
        await sharedPrimary.route(exportPath,route=>route.fulfill({
          status:200,contentType:'application/json',json:exportFixture,
        }),{times:1});
        const [download] = await Promise.all([sharedPrimary.waitForEvent('download'),exportButton.click()]);
        assert.equal(download.suggestedFilename(),'trillionai-my-data.json');
        assert.equal(exportedFiles,1,'only the currently authenticated operation downloads');
        await sharedPrimary.getByRole('button',{name:'Sign out',exact:true}).click();
        await sharedPrimary.locator('#login-email').waitFor();
        console.log('PASS mounted export: scope notice, stale/invalid/wrong-subject replies denied, active session downloads once');
        await signIn(isolated,email,password);
        isolated.once('dialog',dialog=>dialog.accept());
        const globalReceipt = isolated.waitForResponse(response =>
          new URL(response.url()).pathname==='/auth/logout' && response.request().method()==='POST');
        await isolated.getByRole('button',{name:'Sign out all devices',exact:true}).click();
        const globalResponse = await globalReceipt;
        assert.deepEqual(globalResponse.request().postDataJSON(),{scope:'global'});
        assert.ok(globalResponse.ok(),'audited Identity API confirms all-session scope');
        assert.equal((await globalResponse.json()).scope,'global');
        await isolated.locator('#login-email').waitFor();
        console.log('PASS mounted web sign-out confirms all-session scope and clears this tab');
        const verifyPreviousSession = await recovery.priorSession();
        await isolated.getByRole('button',{name:'Forgot your password?',exact:true}).click();
        await isolated.getByLabel('Email',{exact:true}).fill(recovery.email);
        const neutralMailNotice = 'If this address is eligible, check your email. If nothing arrives, try again later.';
        await isolated.route(url=>url.origin===SITE && url.pathname==='/auth/v1/recover', async route=>{
          assert.equal(route.request().method(),'POST');
          await route.fulfill({status:429,json:{error_code:'over_email_send_rate_limit',msg:'Fixture mail cooldown'}});
        },{times:1});
        await isolated.getByRole('button',{name:'Send recovery link',exact:true}).click();
        await isolated.getByText(neutralMailNotice,{exact:true}).waitFor();
        assert.equal(await isolated.getByRole('alert').count(),0,'cooldown never shows an address-specific failure');
        const recoveryRequest = isolated.waitForResponse(response =>
          new URL(response.url()).pathname==='/auth/v1/recover' && response.request().method()==='POST');
        await isolated.getByRole('button',{name:'Send recovery link',exact:true}).click();
        const recoveryResponse = await recoveryRequest;
        const responseCode = recoveryResponse.ok() ? null : (await recoveryResponse.json().catch(()=>({}))).error_code;
        assert.ok(recoveryResponse.ok(), 'disposable recovery request failed: ' +
          recoveryResponse.status() + (typeof responseCode==='string' && /^[a-z_]+$/.test(responseCode) ? ': '+responseCode : ''));
        await isolated.getByText(neutralMailNotice,{exact:true}).waitFor();
        assert.equal(await signedInAs(isolated,recovery.email).count(),0,'requesting a link alone does not sign in');
        const recoveryLink = await recovery.capture();
        assert.ok(recoveryLink instanceof URL && recoveryLink.origin===SITE &&
          recoveryLink.pathname==='/auth/v1/verify','local capture provided an exact provider link');
        await isolated.goto(recoveryLink.href);
        const savePassword = isolated.getByRole('button',{name:'Save new password',exact:true});
        await savePassword.waitFor();
        const recoveryLanding = new URL(isolated.url());
        assert.equal(recoveryLanding.origin,SITE);
        assert.equal(recoveryLanding.pathname,'/reset');
        assert.equal(recoveryLanding.search,'','the SDK removes the one-time callback code');
        assert.equal(recoveryLanding.hash,'','no auth credential is left in the URL fragment');
        assert.equal(await isolated.getByRole('heading',{name:'Profile',exact:true}).count(),0,
          'the recovery view does not mount ordinary account controls');
        await isolated.getByLabel('New password',{exact:true}).fill(recovery.replacementPassword);
        await isolated.getByLabel('Confirm password',{exact:true}).fill(recovery.replacementPassword);
        await savePassword.click();
        await isolated.getByText('Password updated. Sign in again with your new password.',{exact:true}).waitFor();
        await isolated.locator('#login-email').waitFor();
        await verifyPreviousSession();
        await signIn(isolated,recovery.email,recovery.replacementPassword);
        await isolated.getByRole('button',{name:'Sign out',exact:true}).click();
        await isolated.locator('#login-email').waitFor();
        console.log('PASS mounted password recovery: neutral request, exact callback, old credential and session retired, new sign-in works');
        const providerRefusal = isolated.waitForResponse(response => new URL(response.url()).pathname==='/auth/v1/verify');
        await isolated.goto(recoveryLink.href);
        const refusal = await providerRefusal;
        const rawLocation = refusal.headers().location;
        const refused = rawLocation ? new URL(rawLocation,SITE) : null;
        const refusalCode = refused?.searchParams.get('error_code') ??
          new URLSearchParams(refused?.hash.slice(1)).get('error_code');
        assert.ok(refusal.status()===303 && refused?.origin===SITE &&
          refused.pathname==='/reset' && refusalCode==='otp_expired',
          'provider refused the used link at the exact recovery landing');
        await isolated.getByText('This link could not be used. Request a new password reset link.',{exact:true}).waitFor();
        const deniedLanding = new URL(isolated.url());
        assert.equal(deniedLanding.origin,SITE);
        assert.equal(deniedLanding.pathname,'/reset');
        assert.equal(deniedLanding.search,'');
        assert.equal(deniedLanding.hash,'');
        assert.equal(await savePassword.count(),0,'a denied link never renders the password update form');
        await isolated.getByRole('link',{name:'Back to sign in',exact:true}).click();
        await isolated.locator('#login-email').waitFor();
        console.log('PASS browser recovery shows clear guidance after a used link with no account access');
        assert.equal((await context.cookies()).length,0,'no cookies remain in the reference browser context');
        assert.ok(cookieHeaders.length > 0,'observed live fixture responses');
        assert.ok((await Promise.all(cookieHeaders)).every(count => count === 0),
          'the exercised responses never issue Set-Cookie');
        assert.equal(offOriginRequests+offOriginViolations,0,
          'the reference flows did not attempt external requests, including attempts blocked by CSP');
        console.log('PASS mounted reference browser privacy: no cookies, Set-Cookie headers or external requests across exercised flows');
      } finally {
        await browser.close();
      }
    },
  };
}
