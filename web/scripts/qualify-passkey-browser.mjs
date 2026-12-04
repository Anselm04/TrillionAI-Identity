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

export async function qualifyPasskeyBrowser({ claimant, control }) {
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
    } else if (url.pathname.startsWith('/auth/v1/')) {
      const upstream = request({
        hostname: '127.0.0.1', port: 38881,
        path: url.pathname.slice('/auth/v1'.length) + url.search,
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
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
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
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      rp.closeAllConnections();
      await new Promise(resolve => rp.close(resolve));
    }
  }
}
