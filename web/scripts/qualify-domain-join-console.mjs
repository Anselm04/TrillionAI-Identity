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
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import { DomainJoinIntake, DomainJoinReview } from "./src/DomainJoin";
      const fixture = globalThis.fixture = { requests: 0, authEvents: new Set(), finish: null };
      function Harness() {
        const [org, setOrg] = useState("first");
        return <><button onClick={() => setOrg("second")}>Switch fixture organisation</button>
          <DomainJoinIntake submit={async () => {
            fixture.requests++;
            return {ok:true,status:202,data:{message:"If eligible, your request will be available for review."}};
          }}/>
          <DomainJoinReview key={org} load={after => new Promise(resolve => {
            fixture.finish = resolve;
          })}/></>;
      }
      createRoot(document.getElementById("root")).render(<Harness />);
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
const html = '<!doctype html><meta charset="utf-8"><title>Domain join fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-domain-join-browser-"));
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
  await page.goto(origin);
  const row = {
    request_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",email:"pending@example.test",
    requested_at:"2026-12-05T08:30:00+00:00",
  };
  const send = page.getByRole("button",{name:"Request organisation review",exact:true});
  const load = page.getByRole("button",{name:"Load domain join requests",exact:true});
  const receipt = page.getByText("If eligible, your request will be available for review.",{exact:true});
  await send.click();
  await receipt.waitFor();
  assert.equal(await page.evaluate(()=>fixture.requests),1);
  assert.equal(await page.getByText(row.email,{exact:false}).count(),0);

  await load.click();
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:[row],next:null});
  await page.getByText(row.email,{exact:false}).waitFor();
  await page.evaluate(()=>[...fixture.authEvents].forEach(fn=>fn("SIGNED_OUT")));
  await page.getByText(row.email,{exact:false}).waitFor({state:"hidden"});

  await load.click();
  await page.getByRole("button",{name:"Switch fixture organisation"}).click();
  await page.evaluate(async data=>{
    fixture.finish({ok:true,status:200,data});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  },{requests:[row],next:null});
  assert.equal(await page.getByText(row.email,{exact:false}).count(),0);

  await load.click();
  await page.evaluate(()=>fixture.finish({ok:false,status:401,error:"untrusted detail"}));
  await page.getByText("Verify your authenticator again before reviewing requests.",{exact:true}).waitFor();
  assert.equal(await page.getByText("untrusted detail",{exact:false}).count(),0);
  await load.click();
  const first = Array.from({length:20}, (_,i) => ({...row,request_id:row.request_id.slice(0,-4)+String(i).padStart(4,"0")}));
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:first,next:first.at(-1).request_id});
  await page.getByRole("button",{name:"Next domain join page",exact:true}).click();
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:[first[0]],next:null});
  await page.getByText("The review page could not be confirmed. Reload to try again.",{exact:true}).waitFor();
  assert.equal(await page.getByText(row.email,{exact:false}).count(),0);
  console.log("PASS mounted web domain intake, gated review, cursor advance and session or tenant isolation");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
