import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build, resolveConfig } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const pluginName = "identity-production-script-policy";

test("the production Identity document sets its script policy before loading the bundled entry", async () => {
  const result = await build({ root, logLevel: "silent", build: { write: false } });
  const bundles = Array.isArray(result) ? result : [result];
  const output = bundles.flatMap(bundle => bundle.output);
  const html = output.find(item => item.type === "asset" && item.fileName === "index.html")?.source;
  assert.equal(typeof html, "string", "the actual build emitted the HTML entry");
  const policies = [...html.matchAll(/<meta\b[^>]*\bhttp-equiv="Content-Security-Policy"[^>]*>/gi)];
  assert.equal(policies.length, 1, "exactly one enforced policy is included");
  assert.match(policies[0][0].replaceAll("&#39;", "'"), /content="script-src 'self'; object-src 'none'; base-uri 'none'"/);
  assert.ok(policies[0].index > html.indexOf("<head>") && policies[0].index < html.indexOf("</head>"));

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, "the reference app still has an entry script");
  for (const [tag, attributes, body] of scripts) {
    assert.equal(body.trim(), "", "all shipped entry scripts are external");
    const src = /\bsrc="\/([^"]+)"/i.exec(attributes)?.[1];
    assert.ok(output.some(item => item.type === "chunk" && item.fileName === src),
      "entry scripts come from this build, not another origin");
    assert.ok(policies[0].index < html.indexOf(tag), "policy precedes entry scripts");
  }
});

test("the production script policy does not interfere with Vite development refresh", async () => {
  const dev = await resolveConfig({ root, logLevel: "silent" }, "serve");
  assert.ok(!dev.plugins.some(plugin => plugin.name === pluginName));
  assert.ok(dev.plugins.some(plugin => plugin.name === "vite:react-refresh"));
});

test("built sign-in and callback documents carry the portable response policy when served", async () => {
  const result = await build({ root, logLevel: "silent", build: { write: false } });
  const output = (Array.isArray(result) ? result : [result]).flatMap(bundle => bundle.output);
  const asset = name => output.find(item => item.type === "asset" && item.fileName === name)?.source;
  const artifact = asset("identity-response-headers.json");
  assert.equal(typeof artifact, "string", "the real production build must emit an opt-in host policy");
  const policy = JSON.parse(artifact);
  const html = asset("index.html");
  assert.equal(typeof html, "string");
  const entry = output.find(item => item.type === "chunk" && item.isEntry);
  assert.ok(entry);

  // Exercise real HTTP responses with the built bytes and unmodified policy.
  // This miniature loopback host is not a production hosting adapter.
  const routes = new Set(["/", "/verified", "/reset", "/reset/assisted", "/sign-in/link", "/oauth/consent"]);
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://127.0.0.1").pathname;
    if (routes.has(path)) {
      res.writeHead(200, { ...policy.html, "Content-Type": "text/html; charset=utf-8" });
      return res.end(req.method === "HEAD" ? undefined : html);
    }
    if (path === "/" + entry.fileName) {
      return res.writeHead(200, { ...policy.staticAssets, "Content-Type": "application/javascript" }).end(entry.code);
    }
    if (path === "/redirect") {
      return res.writeHead(302, { ...policy.html, Location: "/sign-in/link" }).end();
    }
    res.writeHead(404, { ...policy.html, "Content-Type": "text/plain" }).end("Not found");
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = "http://127.0.0.1:" + server.address().port;
    const assertHeaders = ({ headers }) => {
      assert.equal(headers.get("content-security-policy"), "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
      assert.equal(headers.get("x-frame-options"), "DENY");
      assert.equal(headers.get("x-content-type-options"), "nosniff");
      assert.equal(headers.get("referrer-policy"), "no-referrer");
      assert.equal(headers.get("cache-control"), "no-store");
    };
    for (const path of routes) {
      for (const method of ["GET", "HEAD"]) {
        const response = await fetch(origin + path + "?synthetic=callback", { method });
        assert.equal(response.status, 200);
        assert.match(response.headers.get("content-type"), /^text\/html\b/);
        assertHeaders(response);
        assert.equal(await response.text(), method === "GET" ? html : "");
      }
    }
    const redirect = await fetch(origin + "/redirect?synthetic=callback", { redirect: "manual" });
    assert.equal(redirect.status, 302);
    assertHeaders(redirect);
    assert.equal(redirect.headers.get("location"), "/sign-in/link");
    const missing = await fetch(origin + "/missing", { redirect: "manual" });
    assert.equal(missing.status, 404);
    assertHeaders(missing);
    assert.equal(await missing.text(), "Not found");
    const script = await fetch(origin + "/" + entry.fileName);
    assert.equal(script.status, 200);
    assert.equal(script.headers.get("x-content-type-options"), "nosniff");
    assert.equal(script.headers.get("content-security-policy"), null);
    assert.equal(script.headers.get("cache-control"), null, "asset caching remains a host decision");
    assert.equal(await script.text(), entry.code);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
