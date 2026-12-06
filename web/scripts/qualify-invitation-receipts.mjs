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
      import { OrganisationInvitations } from "./src/OrganisationInvitations";
      import { session } from "./src/supabase";
      createRoot(document.getElementById("root")).render(<OrganisationInvitations session={session}/>);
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
          if (!(/^\\/v1\\/organisations\\/[0-9a-f-]+\\/invitations(?:\\/[0-9a-f-]+)?$/.test(path) || path==="/v1/invitations/accept")) {
            throw new Error("Unexpected request");
          }
          local.calls.push(method);
          if (method==="DELETE") return new Response(null,{status:204});
          if (local.held) return new Promise(resolve=>{local.finish=resolve;});
          return Response.json(local.receipt,{status:path.endsWith("/accept")?200:201});
        };
      `,
    }));
  } }],
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Identity invitation receipts fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-invitation-receipts-browser-"));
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
  const inviteCode=page.getByLabel("Private invitation code",{exact:true});
  const create=page.getByRole("button",{name:"Create invitation"});
  const accept=page.getByRole("button",{name:"Accept invitation"});
  const org="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const code="A".repeat(43);
  await page.getByLabel("Organisation ID").fill(org);
  await page.getByLabel("Recipient email").fill("synthetic@example.invalid");
  await create.click();
  await page.getByText(/creation status is unknown/).waitFor();
  assert.equal(await inviteCode.count(),0);
  await page.evaluate(({org,code})=>{fixture.receipt={id:org,token:code,expiresAt:"2026-12-15T00:00:00.000Z"};},{org,code});
  await create.click();
  await page.getByText(/Invitation created/).waitFor();
  assert.equal(await inviteCode.count(),1);
  await page.getByRole("button",{name:"Revoke invitation"}).click();
  await page.getByText(/Invitation revoked/).waitFor();
  assert.equal(await inviteCode.count(),0);
  const entered=page.getByLabel("Invitation code",{exact:true});
  await entered.fill(code);
  await page.evaluate(()=>{fixture.receipt={};});
  await accept.click();
  await page.getByText(/acceptance status is unknown/).waitFor();
  await page.evaluate(org=>{fixture.receipt={organisation_id:org};},org);
  await accept.click();
  await page.getByText(/Invitation accepted/).waitFor();
  assert.equal(await entered.inputValue(),"");
  await page.evaluate(()=>{fixture.held=true;});
  await create.click();
  await page.waitForFunction(()=>typeof fixture.finish==="function");
  await page.evaluate(({org,code})=>{
    fixture.switchSession();
    fixture.finish(Response.json({id:org,token:code,expiresAt:"2026-12-15T00:00:00.000Z"}));
  },{org,code});
  await page.getByLabel("Organisation ID").waitFor();
  assert.equal(await page.getByLabel("Organisation ID").inputValue(),"");
  assert.equal(await inviteCode.count(),0);
  assert.deepEqual(await page.evaluate(()=>fixture.calls),["POST","POST","DELETE","POST","POST","POST"]);
  console.log("PASS mounted invitation receipts: reject empty success, preserve bodyless revocation, suppress old-session code");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
