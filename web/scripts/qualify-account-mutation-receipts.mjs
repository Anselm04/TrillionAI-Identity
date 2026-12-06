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
      import App from "./src/App";
      createRoot(document.getElementById("root")).render(<App/>);
    `,
  },
  define: { "import.meta.env": JSON.stringify({ VITE_IDENTITY_API_URL: "https://identity-api.example.invalid" }) },
  plugins: [{ name: "fixture-auth", setup(builder) {
    builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: "auth", namespace: "fixture" }));
    builder.onLoad({ filter: /^auth$/, namespace: "fixture" }, () => ({
      contents: `
        const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
        const initial = {
          access_token: "fixture." + btoa(JSON.stringify({session_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"})).replaceAll("=","") + ".unsigned",
          user: {id,email:"synthetic@example.invalid",identities:[]}
        };
        const fixture = globalThis.fixture = { calls: [], clear: 0, receipt: {}, responseStatus: 200, localOutcome: "untouched", accessAccount: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", mfa: false, session: initial };
        const listeners = new Set();
        fixture.restore = () => {
          fixture.session = initial;
          for (const listener of listeners) listener("SIGNED_IN", fixture.session);
        };
        fixture.switchMfa = () => {
          fixture.mfa = true;
          fixture.session = {...initial, access_token: initial.access_token.replace(".unsigned",".updated")};
          for (const listener of listeners) listener("SIGNED_IN", fixture.session);
        };
        export const browserSessionPolicy = {};
        export const emailLinkSettings = {};
        export function saveBrowserSessionPreference(){}
        export const supabase = { auth: {
          onAuthStateChange(listener) {
            listeners.add(listener);
            queueMicrotask(() => { if (listeners.has(listener)) listener("INITIAL_SESSION", fixture.session); });
            return {data:{subscription:{unsubscribe(){listeners.delete(listener);}}}};
          },
          async getSession(){return {data:{session:fixture.session}};},
          async getUser(){return {data:{user:fixture.session?.user}};},
          async signOut(){
            fixture.clear++;
            if(fixture.localOutcome==="cleared"){
              fixture.session=null;
              for(const listener of listeners) listener("SIGNED_OUT",null);
            }
            if(fixture.localOutcome==="replacement"){
              const changedId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
              fixture.session={...initial,access_token:"fixture."+
                btoa(JSON.stringify({session_id:changedId})).replaceAll("=","")+".unsigned"};
              for(const listener of listeners) listener("SIGNED_IN",fixture.session);
            }
            return {error:fixture.localOutcome==="failed"?{message:"synthetic local storage failure"}:null};
          },
          mfa:{
            async getAuthenticatorAssuranceLevel(){return {data:{currentLevel:"aal1"}};},
            async listFactors(){return {data:{totp:fixture.mfa?[{id,status:"verified"}]:[]}};}
          }
        }};
        globalThis.fetch = async (target, options) => {
          const route = new URL(target).pathname;
          const method = options.method;
          if (route === "/me") return Response.json({id:fixture.accessAccount,email:initial.user.email,role:"customer",mfa_enabled:false});
          if (route === "/account/subscriptions" && method === "GET") {
            return Response.json({subscriptions:[{id:"synthetic",plan:"Fixture",amountLabel:"Fixture",status:"active",store:"direct"}]});
          }
          if ((route === "/account" && method === "DELETE") ||
              (route === "/auth/change-password" && method === "POST") ||
              (route === "/account/mfa/recovery-request" && method === "POST") ||
              (route === "/account/subscriptions/synthetic/cancel" && method === "POST")) {
            fixture.calls.push(route);
            return Response.json(fixture.receipt,{status:fixture.responseStatus});
          }
          return Response.json({error:"Not present in the synthetic fixture"},{status:404});
        };
      `,
    }));
  } }],
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Identity account receipts fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-account-receipts-browser-"));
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
  const found = (pattern) => page.getByText(pattern).waitFor();
  await page.getByText("Account access could not be verified. Please retry.",{exact:true}).waitFor({timeout:2500});
  assert.equal(await page.getByRole("button",{name:"Delete my account"}).count(),0);
  await page.evaluate(()=>{fixture.accessAccount="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";});
  await page.getByRole("button",{name:"Retry",exact:true}).click();
  await found(/Signed in as synthetic/);
  await page.evaluate(() => {
    window.confirm = () => true;
    window.prompt = text => text.startsWith("Type ") ? "DELETE" : "synthetic-account-password";
  });
  await page.getByRole("button",{name:"Delete my account"}).click();
  await found(/Account deletion status is unknown/);
  await page.getByRole("button",{name:"View subscriptions"}).click();
  await page.getByRole("button",{name:"Cancel subscription"}).click();
  await found(/Cancellation status is unknown/);
  async function changePassword() {
    await page.getByLabel("Current password",{exact:true}).fill("fixture-current-password");
    await page.getByLabel("New password (12+ characters)",{exact:true}).fill("fixture-strong-replacement");
    await page.getByLabel("Confirm password",{exact:true}).fill("fixture-strong-replacement");
    await page.getByRole("button",{name:"Update password"}).click();
  }
  await changePassword();
  await found(/Password change status is unknown/);
  assert.equal(await page.evaluate(() => fixture.clear), 0);
  await page.evaluate(() => {
    fixture.receipt = {error:"password_changed_session_revoke_unconfirmed"};
    fixture.responseStatus = 502;
  });
  await changePassword();
  const partial = page.getByText(/Your password changed, but signing out prior sessions/);
  await partial.waitFor({timeout:2500});
  assert.equal(await partial.getAttribute("class"),"muted");
  assert.equal(await page.evaluate(()=>fixture.clear),0);
  await page.evaluate(() => {
    fixture.receipt = {updated:true,signedOut:true};
    fixture.localOutcome = "failed";
    fixture.responseStatus = 200;
  });
  await changePassword();
  const local = page.getByText(/Prior sessions were signed out, but sign-out in this browser/);
  await local.waitFor({timeout:2500});
  assert.equal(await local.getAttribute("class"),"muted");
  assert.equal(await page.evaluate(()=>fixture.clear),1);
  await page.evaluate(() => {fixture.localOutcome = "cleared";});
  await changePassword();
  const complete = page.getByText(/Password updated. Sign in again with the new password/);
  await complete.waitFor({timeout:2500});
  assert.equal(await complete.getAttribute("class"),"good");
  assert.equal(await page.evaluate(()=>fixture.clear),2);
  await page.evaluate(()=>{fixture.localOutcome="replacement";fixture.restore();});
  await found(/Signed in as synthetic/);
  await changePassword();
  await page.waitForFunction(()=>fixture.clear===3);
  await found(/Signed in as synthetic/);
  assert.equal(await complete.count(),0);
  await page.evaluate(()=>{fixture.localOutcome="untouched";});
  await page.getByRole("button",{name:"View subscriptions"}).click();
  await page.evaluate(() => {fixture.receipt = {cancelled:true,accessUntil:null};});
  await page.getByRole("button",{name:"Cancel subscription"}).click();
  await found(/Cancellation confirmed/);
  await page.evaluate(() => {fixture.receipt = {deleted:true};});
  await page.getByRole("button",{name:"Delete my account"}).click();
  await found(/Account deletion confirmed/);
  assert.equal(await page.evaluate(() => fixture.clear), 4);
  await page.evaluate(() => fixture.switchMfa());
  const recovery = page.getByRole("button",{name:"I lost access to every authenticator"});
  await recovery.click();
  await found(/Lost-factor request status is unknown/);
  await page.evaluate(() => {fixture.receipt = {requested:true};});
  await recovery.click();
  await found(/Lost-factor request recorded/);
  assert.deepEqual(await page.evaluate(() => fixture.calls), [
    "/account","/account/subscriptions/synthetic/cancel","/auth/change-password",
    "/auth/change-password","/auth/change-password","/auth/change-password","/auth/change-password",
    "/account/subscriptions/synthetic/cancel","/account",
    "/account/mfa/recovery-request","/account/mfa/recovery-request",
  ]);
  console.log("PASS mounted account actions: distinct partial outcomes, one local cleanup attempt, no retry, and no message for a replacement session");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
