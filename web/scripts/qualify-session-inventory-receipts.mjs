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
      import { SessionInventory } from "./src/SessionInventory";
      import { session } from "./src/supabase";
      createRoot(document.getElementById("root")).render(<SessionInventory session={session}/>);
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
        const local = globalThis.fixture = { calls:[], receipt:{}, listStatus:200, httpStatus:200, active:session };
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
          if (!path.startsWith("/account/sessions")) throw new Error("Unexpected request");
          local.calls.push(method);
          if (method==="DELETE") {
            return local.httpStatus===204 ? new Response(null,{status:204}) : Response.json({}, {status:local.httpStatus});
          }
          return Response.json(local.receipt,{status:local.listStatus});
        };
      `,
    }));
  } }],
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Identity session inventory fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-session-inventory-browser-"));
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
  const currentId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const otherId="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const rows=[
    {id:currentId,created_at:null,updated_at:null,current_session:true},
    {id:otherId,created_at:"2026-12-01T00:00:00Z",updated_at:null,current_session:false,
      last_refreshed_at:"2026-12-01T01:00:00Z",session_kind:"connected_application"},
  ];
  const load=page.getByRole("button",{name:"View or refresh sessions"});
  const revoke=page.getByRole("button",{name:"Revoke session"});
  await page.evaluate(rows=>{fixture.receipt={sessions:rows};window.confirm=()=>true;},rows);
  await load.click();
  await page.getByText("Connected application session",{exact:true}).waitFor();
  await page.evaluate(()=>{fixture.listStatus=202;});
  await load.click();
  await page.getByText("Session inventory could not be verified.",{exact:true}).waitFor({timeout:2500});
  assert.equal(await revoke.count(),0);
  await page.evaluate(()=>{fixture.listStatus=200;});
  await load.click();
  await revoke.waitFor();
  await page.evaluate(rows=>{fixture.receipt={sessions:[{...rows[0],id:rows[1].id}]};},rows);
  await load.click();
  await page.getByText("Session inventory could not be verified.",{exact:true}).waitFor({timeout:2500});
  assert.equal(await page.getByText("Current session",{exact:true}).count(),0);
  await page.evaluate(rows=>{fixture.receipt={sessions:rows};},rows);
  await load.click();
  await revoke.waitFor();
  await revoke.click();
  await page.getByText("Session revocation could not be verified. Reload sessions before trying again.",{exact:true}).waitFor({timeout:2500});
  assert.equal(await page.getByText("Session revoked.",{exact:true}).count(),0);
  await page.evaluate(()=>{fixture.httpStatus=204;});
  await load.click();
  await revoke.waitFor();
  await revoke.click();
  await page.getByText("Session revoked.",{exact:true}).waitFor();
  assert.equal(await revoke.count(),0);
  await page.evaluate(()=>fixture.switchSession());
  await page.getByText("Current session",{exact:true}).waitFor({state:"hidden"});
  assert.deepEqual(await page.evaluate(()=>fixture.calls),["GET","GET","GET","GET","GET","DELETE","GET","DELETE"]);
  console.log("PASS mounted session inventory: unconfirmed inventory, wrong session, and ambiguous revocation denied; exact revocation and session cleanup confirmed");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
