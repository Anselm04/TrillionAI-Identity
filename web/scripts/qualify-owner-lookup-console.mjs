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
const customer = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const { outputFiles: [script] } = await build({
  stdin: {
    loader: "tsx", resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import { OwnerCustomerLookup } from "./src/OwnerCustomerLookup";
      const calls = [];
      globalThis.fixture = { calls, finish: null };
      function Harness() {
        const [owner, setOwner] = useState("${owner}");
        return <><button onClick={() => setOwner("${next}")}>Switch fixture session</button>
          <OwnerCustomerLookup key={owner} ownerId={owner} lookup={selector => {
            calls.push(selector);
            return new Promise(resolve => { fixture.finish = resolve });
          }}/></>;
      }
      createRoot(document.getElementById("root")).render(<Harness />);
    `,
  },
  bundle: true, write: false, platform: "browser", target: "chrome120", jsx: "automatic", logLevel: "silent",
});
const html = '<!doctype html><meta charset="utf-8"><title>Owner lookup fixture</title><div id="root"></div><script defer src="/bundle.js"></script>';
let origin;
const server = createServer((req, res) => {
  if (req.method !== "GET" || req.headers.host !== new URL(origin).host) return res.writeHead(400).end();
  const headers = {"cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self'; base-uri 'none'"};
  if (req.url === "/") return res.writeHead(200,{...headers,"content-type":"text/html; charset=utf-8"}).end(html);
  if (req.url === "/bundle.js") return res.writeHead(200,{...headers,"content-type":"application/javascript"}).end(script.contents);
  return res.writeHead(404).end();
});
const home = await mkdtemp(join(tmpdir(),"identity-owner-ui-browser-"));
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
  const email = page.getByRole("textbox",{name:"Verified email"});
  await email.fill("fixture@example.test");
  await email.press("Enter");
  await page.getByRole("status").getByText("Checking for an exact match.").waitFor();
  assert.equal(await email.inputValue(),"");
  assert.equal(await page.getByRole("button",{name:"Find customer"}).isDisabled(),true);
  assert.deepEqual(await page.evaluate(() => fixture.calls),[{email:"fixture@example.test"}]);
  await page.evaluate(id => fixture.finish({ok:true,data:{customer_id:id}}),customer);
  await page.getByText(customer,{exact:true}).waitFor();
  assert.equal(await page.getByText("fixture@example.test",{exact:true}).count(),0);
  await page.getByRole("button",{name:"Clear result"}).click();
  assert.equal(await page.getByText(customer,{exact:true}).count(),0);

  await page.getByRole("combobox",{name:"Search by"}).selectOption("customer_id");
  await page.getByRole("textbox",{name:"Customer ID"}).fill(customer);
  await page.getByRole("button",{name:"Find customer"}).click();
  await page.evaluate(id => fixture.finish({ok:true,data:{customer_id:id}}),other);
  await page.getByRole("status").getByText("Could not verify a customer lookup. Try again.").waitFor();
  assert.equal(await page.getByText(other,{exact:true}).count(),0);

  await page.getByRole("textbox",{name:"Customer ID"}).fill(customer);
  await page.getByRole("button",{name:"Find customer"}).click();
  await page.getByRole("status").getByText("Checking for an exact match.").waitFor();
  await page.getByRole("button",{name:"Switch fixture session"}).click();
  await page.evaluate(id => fixture.finish({ok:true,data:{customer_id:id}}),customer);
  assert.equal(await page.getByText(customer,{exact:true}).count(),0);
  assert.equal(await page.getByRole("textbox",{name:"Verified email"}).inputValue(),"");
  assert.equal(await page.getByRole("status").textContent(),"");
  assert.deepEqual(await page.evaluate(() => fixture.calls.slice(1)),[{customer_id:customer},{customer_id:customer}]);
  console.log("PASS mounted owner lookup: keyboard submit, cleared selector, verified result, mismatch denial, and session-switch cleanup");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(home,{recursive:true,force:true});
}
