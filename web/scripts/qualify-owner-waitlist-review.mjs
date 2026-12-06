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
const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const next = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const { outputFiles: [script] } = await build({
  stdin: {
    loader: "tsx", resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import { OwnerWaitlistReview } from "./src/OwnerWaitlistReview";
      const calls = [];
      globalThis.fixture = { calls, finish: null, authEvent: null, decisions: [], finishDecision: null };
      function Harness() {
        const [owner, setOwner] = useState("${owner}");
        const [enabled, setEnabled] = useState(false);
        return <><button onClick={() => setOwner(current=>current==="${owner}"?"${next}":"${owner}")}>Switch fixture session</button>
          <button onClick={() => setEnabled(true)}>Enable fixture controls</button>
          <OwnerWaitlistReview key={owner} load={cursor => {
            calls.push(cursor);
            return new Promise(resolve => { fixture.finish = resolve });
          }} decide={enabled ? (path, body) => {
            fixture.decisions.push({path,body});
            return new Promise(resolve => { fixture.finishDecision = resolve });
          } : undefined}/></>;
      }
      createRoot(document.getElementById("root")).render(<Harness />);
    `,
  },
  plugins: [{ name: "fixture-auth", setup(builder) {
    builder.onResolve({ filter: /^\.\/supabase$/ }, args =>
      args.importer.endsWith("/use-scoped-operation.ts") ? { path: "auth", namespace: "fixture" } : null);
    builder.onLoad({ filter: /^auth$/, namespace: "fixture" }, () => ({
      contents: `export const supabase={auth:{onAuthStateChange(fn){
        fixture.authEvent=fn;
        return {data:{subscription:{unsubscribe(){ if (fixture.authEvent===fn) fixture.authEvent=null; }}}};
      }}};`,
    }));
  } }],
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Owner waitlist fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-owner-waitlist-browser-"));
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
  const requests = Array.from({length:20},(_,i)=>({
    request_id:"aaaaaaaa-aaaa-4aaa-8aaa-"+String(i).padStart(12,"0"),
    email:"request"+i+"@example.test",
    requested_at:"2026-12-05T08:30:00+00:00",
    expires_at:"2026-12-06T08:30:00+00:00",
  }));
  const cursor={after_id:requests.at(-1).request_id,after_time:requests.at(-1).requested_at};
  const load=page.getByRole("button",{name:"Load first page"});
  await load.focus();
  await load.press("Enter");
  await page.getByText("Loading pending signup requests.").waitFor();
  assert.equal(await load.isDisabled(),true);
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests,next:cursor});
  await page.getByText(requests[0].email,{exact:false}).waitFor();
  await page.getByRole("button",{name:"Next page"}).click();
  assert.equal(await page.getByText(requests[0].email,{exact:false}).count(),0);
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:[requests[0]],next:null});
  await page.getByText("The waitlist page could not be verified.",{exact:false}).waitFor();
  assert.deepEqual(await page.evaluate(()=>fixture.calls),[null,cursor]);

  await load.click();
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:[requests[0]],next:null});
  await page.getByText(requests[0].email,{exact:false}).waitFor();
  await page.evaluate(()=>fixture.authEvent("SIGNED_OUT"));
  await page.getByText(requests[0].email,{exact:false}).waitFor({state:"hidden"});

  await load.click();
  await page.getByRole("button",{name:"Clear list"}).click();
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:[requests[0]],next:null});
  assert.equal(await page.getByText(requests[0].email,{exact:false}).count(),0);

  await load.click();
  await page.getByRole("button",{name:"Switch fixture session"}).click();
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:[requests[0]],next:null});
  assert.equal(await page.getByText(requests[0].email,{exact:false}).count(),0);
  await load.click();
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:[requests[0]],next:null});
  await page.getByText(requests[0].email,{exact:false}).waitFor();
  assert.equal(await page.getByRole("button",{name:/Approve request/}).count(),0);
  await page.getByRole("button",{name:"Enable fixture controls"}).click();
  await page.getByRole("button",{name:/Approve request/}).click();
  assert.equal(await page.getByRole("button",{name:"Cancel decision"}).evaluate(el=>document.activeElement===el),true);
  assert.deepEqual(await page.evaluate(()=>fixture.decisions),[]);
  await page.getByRole("button",{name:"Cancel decision"}).click();
  assert.deepEqual(await page.evaluate(()=>fixture.decisions),[]);
  await page.getByRole("button",{name:/Approve request/}).click();
  await page.getByRole("button",{name:"Confirm approve"}).click();
  await page.getByText("Recording the confirmed decision.").waitFor();
  assert.deepEqual(await page.evaluate(()=>fixture.decisions),[{
    path:"/owner/signup-waitlist/"+requests[0].request_id+"/decision",
    body:{decision:"approve",confirmation:"APPROVE_24_HOURS"},
  }]);
  await page.evaluate(()=>fixture.finishDecision({ok:true,status:200,data:{decision:"declined"}}));
  await page.getByText("The decision could not be confirmed.",{exact:false}).waitFor();
  assert.equal(await page.getByRole("button",{name:/Approve request/}).count(),0);
  await load.click();
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:[requests[0]],next:null});
  await page.getByRole("button",{name:/Decline request/}).click();
  await page.getByRole("button",{name:"Confirm decline"}).click();
  await page.evaluate(()=>fixture.finishDecision({ok:true,status:200,data:{decision:"declined"}}));
  await page.getByText("Request declined.",{exact:false}).waitFor();
  assert.equal((await page.evaluate(()=>fixture.decisions)).length,2);
  await load.click();
  await page.evaluate(data=>fixture.finish({ok:true,status:200,data}),{requests:[requests[0]],next:null});
  await page.getByRole("button",{name:/Approve request/}).click();
  await page.getByRole("button",{name:"Confirm approve"}).click();
  await page.getByText("Recording the confirmed decision.").waitFor();
  await page.getByRole("button",{name:"Switch fixture session"}).click();
  await page.evaluate(()=>fixture.finishDecision({ok:true,status:200,data:{decision:"approved"}}));
  assert.equal(await page.getByText("Approved a 24-hour signup attempt.",{exact:false}).count(),0);
  assert.equal(await page.getByText(requests[0].email,{exact:false}).count(),0);
  console.log("PASS mounted owner waitlist: explicit loading, exact paging, private-data rejection, session/clear isolation, confirmation and ambiguous outcome");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
