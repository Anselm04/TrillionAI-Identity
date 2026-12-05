// Synthetic, loopback-only mounted React interaction. No provider requests.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { createHash } from "node:crypto";

const tools = process.env.PLAYWRIGHT_CORE_DIR ?? "";
const chrome = process.env.CHROME_BIN ?? "";
assert.ok(isAbsolute(tools) && isAbsolute(chrome), "Set reviewed local browser tools");
const manifest = JSON.parse(await readFile(join(tools, "package.json"), "utf8"));
assert.equal(manifest.name, "playwright-core");
assert.equal(manifest.version, "1.57.0");
const { chromium } = await import(pathToFileURL(join(tools, "index.mjs")));
const subject = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const session = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const other = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const content = "Synthetic policy. <b>Displayed literally</b>";
const digest = createHash("sha256").update(content).digest("hex");
const { outputFiles: [script] } = await build({
  stdin: {
    loader: "tsx", resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import { IdentityPolicyReview } from "./src/IdentityPolicyReview";
      const snapshots = ["${session}", "${other}"].map(session =>
        ({user:{id:"${subject}"},access_token:"header."+btoa(JSON.stringify({session_id:session}))+".fixture"}));
      globalThis.fixture = { current:snapshots[0], calls:[], finish:null, match:true };
      const source = "${content}";
      function Harness() {
        const [enabled,setEnabled]=useState(false);
        const [expected,setExpected]=useState(snapshots[0]);
        const [kind,setKind]=useState("terms");
        return <><button onClick={()=>setEnabled(true)}>Enable specimen</button>
          <button onClick={()=>setKind("privacy_notice")}>Privacy specimen</button>
          <button onClick={()=>{fixture.current=snapshots[1];setExpected(snapshots[1]);}}>Switch fixture session</button>
          <IdentityPolicyReview enabled={enabled} kind={kind} options={{
            expectedSession:expected,
            currentSession:async()=>fixture.current,
            loadDocument:async()=>new TextEncoder().encode(fixture.match?source:"Unmatched document").buffer,
            request:async(method,body)=>{
              fixture.calls.push([method,body??null]);
              const publication = {kind,version:"v2",document_sha256:"${digest}",recorded_at:null};
              if (method==="GET") return {documents:[publication]};
              return new Promise(resolve=>{fixture.finish=()=>resolve({...publication,recorded_at:"2026-12-05T00:00:00Z"})});
            }
          }}/></>;
      }
      createRoot(document.getElementById("root")).render(<Harness />);
    `,
  },
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Policy review fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-policy-ui-browser-"));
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
  assert.equal(await page.getByRole("heading",{name:"Terms"}).count(),0);
  await page.getByRole("button",{name:"Enable specimen"}).click();
  await page.getByRole("button",{name:"Review current terms"}).click();
  await page.getByText(content,{exact:true}).waitFor();
  assert.equal(await page.locator("pre b").count(),0);
  assert.deepEqual(await page.evaluate(()=>fixture.calls),[["GET",null]]);
  await page.getByRole("button",{name:"Close review"}).click();
  assert.equal(await page.getByText(content,{exact:true}).count(),0);
  assert.deepEqual(await page.evaluate(()=>fixture.calls),[["GET",null]]);
  await page.getByRole("button",{name:"Review current terms"}).click();
  await page.getByRole("button",{name:"Accept terms"}).click();
  assert.equal(await page.getByRole("button",{name:"Accept terms"}).isDisabled(),true);
  await page.evaluate(()=>fixture.finish());
  await page.getByText("Terms accepted for this version.",{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>fixture.calls.filter(([method])=>method==="POST")),[
    ["POST",{kind:"terms",version:"v2",document_sha256:digest,action:"accept_terms"}],
  ]);
  await page.getByRole("button",{name:"Privacy specimen"}).click();
  await page.evaluate(()=>{fixture.match=false;});
  await page.getByRole("button",{name:"Review current privacy notice"}).click();
  await page.getByText("The current document could not be verified.",{exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Acknowledge privacy notice"}).count(),0);
  await page.evaluate(()=>{fixture.match=true;});
  await page.getByRole("button",{name:"Review current privacy notice"}).click();
  await page.getByRole("button",{name:"Acknowledge privacy notice"}).click();
  await page.getByText("Recording your response.",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Switch fixture session"}).click();
  await page.evaluate(()=>fixture.finish());
  assert.equal(await page.getByText("Privacy notice acknowledged for this version.",{exact:true}).count(),0);
  assert.equal(await page.getByText(content,{exact:true}).count(),0);
  assert.deepEqual(await page.evaluate(()=>fixture.calls.at(-1)),[
    "POST",{kind:"privacy_notice",version:"v2",document_sha256:digest,action:"acknowledge_privacy_notice"},
  ]);
  console.log("PASS policy review: default-off, literal verified content, separate explicit actions, digest denial and session isolation");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
