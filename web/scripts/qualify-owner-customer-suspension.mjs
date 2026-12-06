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
const subject = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const hold = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const { outputFiles: [script] } = await build({
  stdin: {
    loader: "tsx", resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import { OwnerCustomerSuspension } from "./src/OwnerCustomerSuspension";
      globalThis.fixture = { calls: [], finish: null, authEvent: null };
      function Harness() {
        const [owner, setOwner] = useState("${owner}");
        return <><button onClick={() => setOwner("${next}")}>Switch fixture session</button>
          <OwnerCustomerSuspension key={owner} ownerId={owner} request={(path,action) => {
            fixture.calls.push({path,action:action??null});
            return new Promise(resolve=>{fixture.finish=resolve;});
          }}/></>;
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
const html = '<!doctype html><meta charset="utf-8"><title>Owner suspension fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-owner-suspension-browser-"));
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
  const field=page.getByRole("textbox",{name:"Exact customer ID"});
  const check=page.getByRole("button",{name:"Check customer state"});
  const read=async(data,id=subject)=>{
    await field.fill(id);
    await check.click();
    await page.evaluate(value=>fixture.finish({ok:true,status:200,data:value}),data);
  };
  assert.deepEqual(await page.evaluate(()=>fixture.calls),[]);
  await field.fill(owner);
  await check.click();
  await page.getByText("Enter a complete customer ID other than your own.",{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>fixture.calls),[]);
  await read({state:"not_suspended_by_workflow"});
  const review=page.getByRole("button",{name:"Review suspension"});
  await review.click();
  await page.getByText("Confirm suspension for "+subject,{exact:true}).waitFor();
  await page.getByRole("button",{name:"Cancel action"}).click();
  assert.equal((await page.evaluate(()=>fixture.calls)).length,1);
  await review.click();
  await page.getByRole("button",{name:"Confirm suspension"}).click();
  assert.equal(await field.inputValue(),"");
  await page.evaluate(()=>fixture.finish({ok:false,status:503,error:"unconfirmed"}));
  await page.getByText("The change could not be confirmed.",{exact:false}).waitFor();
  assert.equal(await review.count(),0);
  await read({state:"restricted_by_provider_or_conflict"});
  await page.getByText("No change is available here.",{exact:false}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Review restoration"}).count(),0);
  await read({state:"suspended",suspension_id:hold});
  await page.getByRole("button",{name:"Review restoration"}).click();
  await page.getByRole("button",{name:"Confirm restoration"}).click();
  await page.getByText("Submitting the confirmed action.",{exact:true}).waitFor();
  assert.deepEqual((await page.evaluate(()=>fixture.calls)).at(-1), {
    path:"/owner/customers/"+subject+"/suspension", action:{
      action:"restore",confirmation:"RESTORE_CUSTOMER",suspension_id:hold,
    },
  });
  await page.getByRole("button",{name:"Switch fixture session"}).click();
  await page.evaluate(()=>fixture.finish({ok:true,status:200,data:{state:"restored"}}));
  assert.equal(await page.getByText("Customer access restored.",{exact:false}).count(),0);
  assert.equal(await field.inputValue(),"");
  await read({state:"not_suspended_by_workflow"});
  await review.click();
  await page.getByRole("button",{name:"Confirm suspension"}).click();
  await page.getByText("Submitting the confirmed action.",{exact:true}).waitFor();
  await page.evaluate(value=>fixture.finish({ok:true,status:200,data:{state:"suspended",suspension_id:value}}),hold);
  await page.getByText("Customer suspended. Existing Identity sessions were revoked.",{exact:true}).waitFor();

  await read({state:"suspended",suspension_id:hold});
  await page.getByRole("button",{name:"Review restoration"}).click();
  await page.getByRole("button",{name:"Confirm restoration"}).click();
  await page.getByText("Submitting the confirmed action.",{exact:true}).waitFor();
  await page.evaluate(()=>fixture.finish({ok:true,status:200,data:{state:"restored"}}));
  await page.getByText("Customer access restored. They must sign in again.",{exact:true}).waitFor();
  console.log("PASS owner suspension console: exact customer, explicit cancel/confirm, provider restriction, no retry on uncertainty, exact restoration, session isolation");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
