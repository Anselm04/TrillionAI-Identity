// Synthetic, loopback-only mounted password-field interaction. No provider requests.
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
      import { PasswordField } from "./src/vendor/supabase/password-field";
      function Form() {
        const [value, setValue] = useState("");
        const [prior, setPrior] = useState("");
        return <form onSubmit={event=>{event.preventDefault();globalThis.fixtureSubmissions++;}}>
          <PasswordField label="Current password" value={prior} autoComplete="current-password" onChange={event=>setPrior(event.target.value)} />
          <PasswordField label="New password" value={value} autoComplete="new-password" showStrength onChange={event=>setValue(event.target.value)} />
          <button type="button" onClick={()=>setValue("")}>Clear form value</button>
        </form>;
      }
      globalThis.fixtureSubmissions = 0;
      createRoot(document.getElementById("root")).render(<Form/>);
    `,
  },
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Identity password field fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-password-field-browser-"));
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
  const current = page.getByLabel("Current password", {exact:true});
  const next = page.getByLabel("New password", {exact:true});
  const meter = page.locator("meter[aria-label='Estimated password strength']");
  const weak = "password1234";
  const strong = "harbor-echo-sycamore-moonlight-79";
  assert.equal(await next.getAttribute("type"),"password");
  assert.equal(await current.getAttribute("type"),"password");
  assert.equal(await next.getAttribute("autocomplete"),"new-password");
  assert.equal(await current.getAttribute("autocomplete"),"current-password");
  await current.fill(weak);
  await next.fill(weak);
  await meter.waitFor();
  assert.equal(await meter.count(),1);
  assert.ok(Number(await meter.getAttribute("value"))<=1);
  assert.match(await meter.getAttribute("aria-valuetext"),/weak/i);
  const show = page.getByRole("button",{name:"Show new password",exact:true});
  await show.focus();
  await show.press("Space");
  assert.equal(await next.getAttribute("type"),"text");
  assert.equal(await current.getAttribute("type"),"password");
  assert.equal(await next.inputValue(),weak);
  const hide = page.getByRole("button",{name:"Hide new password",exact:true});
  await hide.press("Enter");
  assert.equal(await next.getAttribute("type"),"password");
  assert.equal(await next.inputValue(),weak);
  assert.equal(await page.evaluate(()=>globalThis.fixtureSubmissions),0);
  await next.fill(strong);
  await page.waitForFunction(()=>Number(document.querySelector("meter")?.value)>=3);
  assert.match(await meter.getAttribute("aria-valuetext"),/strong/i);
  await show.click();
  assert.equal(await next.getAttribute("type"),"text");
  await page.getByRole("button",{name:"Clear form value",exact:true}).click();
  await meter.waitFor({state:"detached"});
  await show.waitFor();
  assert.equal(await next.getAttribute("type"),"password");
  await next.fill(weak);
  assert.equal(await next.getAttribute("type"),"password");
  await show.click();
  await next.fill("");
  await show.waitFor();
  assert.equal(await next.getAttribute("type"),"password");
  assert.equal(await current.inputValue(),weak);
  console.log("PASS mounted password field: masking, keyboard visibility toggle, clear-and-remask, local strength feedback and autofill hints verified");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
