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
      import { ServiceCredentials } from "./src/ServiceCredentials";
      import { session } from "./src/supabase";
      createRoot(document.getElementById("root")).render(<ServiceCredentials session={session} organisationId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" clientId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"/>);
    `,
  },
  define: { "import.meta.env": JSON.stringify({ VITE_IDENTITY_API_URL: "https://identity-api.example.invalid" }) },
  plugins: [{ name: "fixture-auth", setup(builder) {
    builder.onResolve({ filter: /^\.\/(src\/)?supabase$/ }, () => ({ path: "auth", namespace: "fixture" }));
    builder.onLoad({ filter: /^auth$/, namespace: "fixture" }, () => ({
      contents: `
        const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
        export const session={
          access_token:"fixture."+btoa(JSON.stringify({session_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"})).replaceAll("=","")+".unsigned",
          user:{id}
        };
        const listeners=new Set();
        const local = globalThis.fixture = { calls:[], receipt:{}, held:false, finish:null, active:session };
        local.switchSession = () => {
          local.active={...session,access_token:"fixture."+btoa(JSON.stringify({session_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc"})).replaceAll("=","")+".unsigned"};
          for(const listener of listeners) listener("SIGNED_IN",local.active);
        };
        export const supabase={auth:{
          getSession:async()=>({data:{session:local.active}}),
          onAuthStateChange(listener){listeners.add(listener);return {data:{subscription:{unsubscribe(){listeners.delete(listener);}}}};}
        }};
        globalThis.fetch=async (input,options)=>{
          const path=new URL(input).pathname;
          const method=options.method;
          if (!path.endsWith("/credentials")) throw new Error("Unexpected request");
          if (method==="GET") return Response.json({credentials:[],next_cursor:null});
          local.calls.push(method);
          if (local.held) return new Promise(resolve=>{local.finish=resolve;});
          return Response.json(local.receipt,{status:201});
        };
      `,
    }));
  } }],
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Identity service key receipts fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-service-key-browser-"));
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
  const display=page.getByLabel("One-time service credential");
  const name=page.getByLabel("Credential name");
  const generate=page.getByRole("button",{name:"Generate service credential"});
  await name.fill("Synthetic old");
  await page.evaluate(()=>{
    fixture.receipt={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",name:"Synthetic old",
      secret:"tai_sk_"+"a".repeat(64),scopes:["identity:service:read"],
      expires_at:"2026-12-15T00:00:00.000Z",one_time_display:true};
  });
  await generate.click();
  await display.waitFor();
  assert.equal(await display.count(),1);
  await name.fill("Synthetic new");
  await page.evaluate(()=>{fixture.receipt={secret:"not-the-expected-key",one_time_display:true};});
  await generate.click();
  await page.getByText(/Credential creation status is unknown/).waitFor();
  assert.equal(await display.count(),0);
  await page.evaluate(()=>{fixture.held=true;});
  await generate.click();
  await page.waitForFunction(()=>typeof fixture.finish==="function");
  await page.evaluate(()=>{
    fixture.switchSession();
    fixture.finish(Response.json({id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",name:"Synthetic new",
      secret:"tai_sk_"+"b".repeat(64),scopes:["identity:service:read"],
      expires_at:"2026-12-15T00:00:00.000Z",one_time_display:true}));
  });
  assert.equal(await name.inputValue(),"");
  assert.equal(await display.count(),0);
  assert.deepEqual(await page.evaluate(()=>fixture.calls),["POST","POST","POST"]);
  console.log("PASS mounted service key receipt: no old key after an ambiguous replacement and no late key after session change");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
