// Disposable, loopback-only form interaction with no Auth or email calls.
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
      import { SignupWaitlist } from "./src/SignupWaitlist";
      globalThis.fixture = { calls: [], finish: null };
      function Harness() {
        const [show,setShow] = useState(false);
        return <><button onClick={() => setShow(!show)}>Change fixture page</button>
          {show && <SignupWaitlist submit={payload=>{
            fixture.calls.push(payload);
            return new Promise(resolve=>{fixture.finish=resolve;});
          }}/>}</>;
      }
      createRoot(document.getElementById("root")).render(<Harness />);
    `,
  },
  plugins: [{
    name: "fixture-no-service",
    setup(builder) {
      builder.onResolve({filter:/^\.\/api$/}, args => {
        if (args.importer.endsWith("/SignupWaitlist.tsx")) return {path:"disabled",namespace:"fixture-api"};
      });
      builder.onLoad({filter:/.*/,namespace:"fixture-api"},()=>({
        contents:"export function publicPost(){ throw Error('Unexpected fixture network call') }",
      }));
    },
  }],
  bundle:true,write:false,platform:"browser",target:"chrome120",jsx:"automatic",logLevel:"silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Signup waitlist fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-waitlist-browser-"));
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
  const action=page.getByRole("button",{name:"Request invite"});
  const pageButton=page.getByRole("button",{name:"Change fixture page"});
  assert.equal(await action.count(),0);
  await pageButton.click();
  const email=page.getByRole("textbox",{name:"Email for a signup invite"});
  const consent=page.getByRole("checkbox",{name:"I ask to be contacted at this email about a signup invite."});
  await email.fill("Person@Example.Test");
  await action.click();
  assert.equal(await page.evaluate(()=>fixture.calls.length),0);
  await consent.check();
  await email.press("Enter");
  await page.getByText("Submitting your request.",{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>fixture.calls),
    [{email:"person@example.test",request_invite_contact:true}]);
  assert.equal(await action.isDisabled(),true);
  await page.evaluate(()=>fixture.finish({ok:true,data:{account:"fixture-secret"}}));
  await page.getByText("If eligible, your waitlist request may be reviewed.",{exact:true}).waitFor();
  assert.equal(await email.inputValue(),"");
  assert.equal(await consent.isChecked(),false);
  assert.equal(await page.getByText("fixture-secret").count(),0);
  await email.fill("next@example.test");
  await consent.check();
  await action.click();
  await page.getByText("Submitting your request.",{exact:true}).waitFor();
  await pageButton.click();
  await page.evaluate(()=>fixture.finish({ok:true,data:{}}));
  await pageButton.click();
  assert.equal(await email.inputValue(),"");
  assert.equal(await page.getByRole("status").textContent(),"");
  assert.equal(await page.evaluate(()=>fixture.calls.length),2);
  console.log("PASS mounted waitlist: explicit intent, single request, neutral acknowledgement and late-response discard");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
