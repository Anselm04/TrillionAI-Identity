import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

// Loopback only: browser, relying party and provider are all disposable.
const SITE = 'http://localhost:38445';
const HOST = 'localhost:38445';
const HTML = '<!doctype html><meta charset="utf-8"><title>Disposable passkey fixture</title><script defer src="/browser.js"></script>';

export async function qualifyPasskeyBrowser({ claimant, control, identityApiPort, transport = "internal" }) {
  assert.ok(transport === "internal" || transport === "usb", "unexpected disposable authenticator transport");
  assert.ok(Number.isSafeInteger(identityApiPort) && identityApiPort > 0 && identityApiPort <= 65535);
  assert.ok([claimant, control].every(c => c.email.endsWith('@identity.invalid')));
  assert.notEqual(claimant.userId, control.userId);
  const tools = process.env.PLAYWRIGHT_CORE_DIR ?? '';
  const executablePath = process.env.CHROME_BIN ?? '';
  assert.ok(isAbsolute(tools) && isAbsolute(executablePath), 'Specify absolute paths to reviewed browser tools');
  const manifest = JSON.parse(readFileSync(join(tools, 'package.json'), 'utf8'));
  assert.equal(manifest.name, 'playwright-core');
  assert.equal(manifest.version, '1.57.0');
  const { chromium } = await import(pathToFileURL(join(tools, 'index.mjs')));
  const { outputFiles: [bundle] } = await build({
    entryPoints: [fileURLToPath(new URL('./passkey-browser-fixture-entry.mjs', import.meta.url))],
    bundle: true, write: false, platform: 'browser', target: 'chrome120', logLevel: 'silent',
  });
  const { outputFiles: [app] } = await build({
    entryPoints: [fileURLToPath(new URL('./passkey-browser-app-entry.tsx', import.meta.url))],
    bundle: true, write: false, platform: 'browser', target: 'chrome120', jsx: 'automatic', logLevel: 'silent',
    define: {
      'import.meta.env': JSON.stringify({
        DEV: true, VITE_SUPABASE_URL: SITE, VITE_SUPABASE_PUBLISHABLE_KEY: 'synthetic-local-publishable-key',
        VITE_IDENTITY_API_URL: SITE, VITE_IDENTITY_PASSKEY_ORIGIN: SITE,
      }),
    },
  });
  const rp = createServer((req, res) => {
    if (req.headers.host !== HOST) { res.writeHead(400).end(); return; }
    const url = new URL(req.url, SITE);
    if (url.origin !== SITE) { res.writeHead(400).end(); return; }
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
        'content-security-policy': "default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'",
      }).end(HTML);
    } else if (req.method === 'GET' && url.pathname === '/browser.js') {
      res.writeHead(200, { 'content-type': 'application/javascript', 'cache-control': 'no-store' }).end(bundle.contents);
    } else if (req.method === 'GET' && url.pathname === '/app') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
        'content-security-policy': "default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'",
      }).end('<!doctype html><meta charset="utf-8"><div id="root"></div><script defer src="/app.js"></script>');
    } else if (req.method === 'GET' && url.pathname === '/app.js') {
      res.writeHead(200, { 'content-type': 'application/javascript', 'cache-control': 'no-store' }).end(app.contents);
    } else if (url.pathname.startsWith('/auth/v1/') || (req.method === 'GET' && url.pathname === '/me')) {
      const providerRoute = url.pathname.startsWith('/auth/v1/');
      const upstream = request({
        hostname: '127.0.0.1', port: providerRoute ? 38881 : identityApiPort,
        path: (providerRoute ? url.pathname.slice('/auth/v1'.length) : url.pathname) + url.search,
        method: req.method, headers: req.headers,
      }, reply => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      });
      upstream.on('error', () => res.writeHead(502).end());
      req.pipe(upstream);
    } else res.writeHead(404).end();
  });

  let browser;
  try {
    await new Promise((resolve, reject) => rp.listen(38445, '127.0.0.1', resolve).once('error', reject));
    browser = await chromium.launch({
      executablePath, chromiumSandbox: true,
      env: { PATH: process.env.PATH, HOME: process.env.HOME },
      args: [
        '--disable-background-networking', '--disable-component-update', '--disable-sync',
        '--no-first-run', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
      ],
      timeout: 15_000,
    });
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', route => new URL(route.request().url()).origin === SITE ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport, hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    }});
    await page.goto(SITE, { timeout: 10_000 });
    await page.waitForFunction(() => typeof globalThis.runIdentityPasskeyFixture === 'function', null, { timeout: 10_000 });
    let result;
    try {
      result = await page.evaluate(input => globalThis.runIdentityPasskeyFixture(input), { claimant, control });
    } catch {
      throw new Error('Disposable passkey scenario failed in browser');
    }
    assert.equal(result, 'pass', 'provider-backed browser passkey ceremony');
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
    const { authenticatorId: mountedAuthenticator } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport, hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    }});
    await page.goto(SITE + '/app', { timeout: 10_000 });
    await page.getByLabel('Email', { exact: true }).first().fill(control.email);
    await page.getByLabel('Password', { exact: true }).fill(control.password);
    await page.locator('form').filter({ has: page.getByRole('heading', { name: 'Sign in', exact: true }) })
      .getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByText('Signed in as ' + control.email, { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Add a passkey', exact: true }).click();
    await page.getByText('Passkey added to this account.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    const usePasskey = page.getByRole('button', { name: 'Sign in with a passkey', exact: true });
    await usePasskey.waitFor();
    await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId: mountedAuthenticator, enabled: false });
    await usePasskey.click();
    const cancel = page.getByRole('button', { name: 'Cancel passkey prompt', exact: true });
    await cancel.waitFor();
    const passwordSubmit = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Sign in', exact: true }) })
      .getByRole('button', { name: 'Sign in', exact: true });
    assert.ok(await passwordSubmit.isDisabled(), 'password sign-in is held during the open passkey prompt');
    await cancel.click();
    await cancel.waitFor({ state: 'detached' });
    assert.ok(await usePasskey.isEnabled(), 'passkey sign-in remains available after cancellation');
    assert.ok(await passwordSubmit.isEnabled(), 'password fallback is restored after cancellation');
    assert.equal(await page.getByText('Signed in as ' + control.email, { exact: true }).count(), 0);
    await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId: mountedAuthenticator, enabled: true });
    await usePasskey.click();
    await page.getByText('Signed in as ' + control.email, { exact: true }).waitFor();
    await page.getByRole('button', { name: 'View passkeys', exact: true }).click();
    const remove = page.getByRole('button', { name: 'Remove passkey 1', exact: true });
    await remove.waitFor();
    page.once('dialog', dialog => dialog.dismiss());
    await remove.click();
    assert.ok(await remove.isVisible(), 'dismissing removal leaves the enrolled key');
    page.once('dialog', dialog => dialog.accept());
    await remove.click();
    await page.getByText('Passkey removed from this account.', { exact: true }).waitFor();
    await page.getByText('No passkeys on this account.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await usePasskey.click();
    await page.getByText('Could not sign in with a passkey. Use another sign-in method or try again.', { exact: true }).waitFor();
    await page.getByLabel('Email', { exact: true }).first().fill(control.email);
    await page.getByLabel('Password', { exact: true }).fill(control.password);
    await passwordSubmit.click();
    await page.getByText('Signed in as ' + control.email, { exact: true }).waitFor();
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      rp.closeAllConnections();
      await new Promise(resolve => rp.close(resolve));
    }
  }
}
