// Synthetic, loopback-only mounted React interaction. No provider requests.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const tools = process.env.PLAYWRIGHT_CORE_DIR ?? "";
const chrome = process.env.CHROME_BIN ?? "";
assert.ok(isAbsolute(tools) && isAbsolute(chrome), "Set reviewed local browser tools");
const manifest = JSON.parse(await readFile(join(tools, "package.json"), "utf8"));
assert.equal(manifest.name, "playwright-core");
assert.equal(manifest.version, "1.57.0");
const { chromium } = await import(pathToFileURL(join(tools, "index.mjs")));
const { outputFiles: [script] } = await build({
  stdin: {
    loader: "tsx", resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { createRoot } from "react-dom/client";
      import { CustomerSupportConsent, OwnerSupportView } from "./src/CustomerSupportView";
      const fixture = globalThis.fixture = { opens: 0, authEvents: new Set(), finish: null };
      const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      createRoot(document.getElementById("root")).render(<>
        <CustomerSupportConsent open={async () => {
          fixture.opens++;
          return {ok:true,data:{grant_id:id,expires_at:new Date(Date.now()+8*60*1000).toISOString()}};
        }} revoke={async () => ({ok:true,data:{}})}/>
        <OwnerSupportView load={id => new Promise(resolve => { fixture.finish = resolve; })}/>
      </>);
    `,
  },
  plugins: [{ name: "fixture-auth", setup(builder) {
    builder.onResolve({ filter: /^\.\/supabase$/ }, args =>
      args.importer.endsWith("/use-scoped-operation.ts") ? { path: "auth", namespace: "fixture" } : null);
    builder.onLoad({ filter: /^auth$/, namespace: "fixture" }, () => ({
      contents: `export const supabase={auth:{onAuthStateChange(fn){
        fixture.authEvents.add(fn);
        return {data:{subscription:{unsubscribe(){fixture.authEvents.delete(fn);}}}};
      }}};`,
    }));
  } }],
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Identity support view fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-support-view-browser-"));
let browser;
try {
  await new Promise((resolve,reject) => server.listen(0,"127.0.0.1",resolve).once("error",reject));
  origin = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({
    executablePath: chrome, chromiumSandbox: true,
    env: { PATH: process.env.PATH, HOME: home },
    args: ["--disable-background-networking","--disable-component-update","--disable-sync","--no-first-run",
      "--no-proxy-server","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    timeout:15000,
  });
  const context = await browser.newContext({serviceWorkers:"block"});
  await context.route("**/*",route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.install();
  await page.goto(origin);
  const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const allow=page.getByRole("button",{name:"Allow read-only support",exact:true});
  const consent=page.getByRole("checkbox",{name:/I allow this read-only check/});
  await consent.waitFor();
  assert.equal(await allow.isEnabled(),false);
  assert.equal(await page.evaluate(()=>fixture.opens),0);
  await consent.check();
  await allow.click();
  const reference=page.getByRole("textbox",{name:"Private support reference"});
  await reference.waitFor();
  assert.equal(await reference.inputValue(),id);
  await page.clock.fastForward(8*60*1000+1000);
  await reference.waitFor({state:"hidden"});
  await page.getByText("Support reference expired.",{exact:true}).waitFor();
  await consent.check();
  await allow.click();
  await reference.waitFor();
  await page.getByRole("button",{name:"Revoke read-only support",exact:true}).click();
  await reference.waitFor({state:"hidden"});

  const input=page.getByRole("textbox",{name:"Customer support reference"});
  const review=page.getByRole("button",{name:"Check read-only support view"});
  await input.fill(id);
  await review.click();
  await page.evaluate(()=>fixture.finish({ok:true,data:{email_verified:true,authenticator_configured:false}}));
  await page.getByText("No verified authenticator configured",{exact:true}).waitFor();
  await page.evaluate(()=>[...fixture.authEvents].forEach(fn=>fn("SIGNED_OUT")));
  await page.getByText("No verified authenticator configured",{exact:true}).waitFor({state:"hidden"});

  await input.fill(id);
  await review.click();
  await page.getByRole("button",{name:"Clear support result"}).click();
  await page.evaluate(async()=>{
    fixture.finish({ok:true,data:{email_verified:true,authenticator_configured:false}});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  assert.equal(await page.getByText("Email verified",{exact:true}).count(),0);
  console.log("PASS mounted support view: explicit consent, reference revocation, and no stale owner status");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
