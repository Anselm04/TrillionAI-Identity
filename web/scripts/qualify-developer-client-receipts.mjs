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
      import { DeveloperApplications } from "./src/DeveloperApplications";
      import { session } from "./src/supabase";
      createRoot(document.getElementById("root")).render(<DeveloperApplications session={session}/>);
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
        const local = globalThis.fixture = { calls:[], receipt:{}, rows:[], httpStatus:200, active:session };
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
          if (path==="/v1/organisations"){
            return Response.json({organisations:[{id,name:"Synthetic tenant",role:"owner"}]});
          }
          if (!path.startsWith("/v1/organisations/") || !path.includes("/clients")) throw new Error("Unexpected request");
          local.calls.push(method);
          if (method==="DELETE"){
            if(local.httpStatus===204){local.rows=[];return new Response(null,{status:204});}
            return Response.json({}, {status:local.httpStatus});
          }
          if (method==="POST") return Response.json(local.receipt,{status:201});
          return Response.json({clients:local.rows,next_cursor:null});
        };
      `,
    }));
  } }],
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Identity developer registry fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-developer-registry-browser-"));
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
  const org="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const id="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const input={name:"Synthetic application",client_type:"public",redirect_uris:["https://identity.example.invalid/callback"]};
  await page.evaluate(()=>{window.confirm=()=>true;});
  await page.getByRole("button",{name:"Refresh organisations"}).click();
  await page.getByRole("combobox").first().selectOption(org);
  const register=page.getByRole("button",{name:"Register application"});
  const appName=page.getByLabel("Application name");
  await appName.fill(input.name);
  await page.getByLabel("HTTPS callback URLs (one per line)",{exact:true}).fill(input.redirect_uris[0]);
  await page.evaluate(({id,input})=>{fixture.receipt={...input,id,client_type:"confidential"};},{id,input});
  await register.click();
  await page.getByText("Registration status is unknown. Refresh the application registry before trying again.",{exact:true}).waitFor({timeout:2500});
  assert.equal(await appName.inputValue(),input.name);
  await page.evaluate(({id,input})=>{
    fixture.receipt={...input,id};
    fixture.rows=[{...input,id,created_at:"2026-12-01T00:00:00Z",revoked_at:null}];
  },{id,input});
  await register.click();
  await page.getByText("Application registered",{exact:true}).waitFor();
  const revoke=page.getByRole("button",{name:"Revoke registration"});
  await revoke.click();
  await page.getByText("Revocation could not be verified. Refresh the application registry before trying again.",{exact:true}).waitFor();
  assert.equal(await revoke.count(),0);
  await page.getByRole("button",{name:"Refresh application registry"}).click();
  await revoke.waitFor();
  await page.evaluate(()=>{fixture.httpStatus=204;});
  await revoke.click();
  await page.getByText("Application registration revoked.",{exact:true}).waitFor();
  assert.equal(await revoke.count(),0);
  assert.deepEqual(await page.evaluate(()=>fixture.calls),["GET","POST","POST","GET","DELETE","GET","DELETE","GET"]);
  console.log("PASS mounted developer registry: mismatched issuance and ambiguous revocation denied; exact receipts accepted");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
