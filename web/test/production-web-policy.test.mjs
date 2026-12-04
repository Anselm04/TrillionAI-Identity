import assert from "node:assert/strict";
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
