import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";

test("a host can import and render the public React auth export without standalone configuration", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({
    root,
    configFile: false,
    envFile: false,
    envPrefix: "IDENTITY_EMBEDDED_FIXTURE_",
    logLevel: "silent",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null },
    appType: "custom",
  });
  try {
    const { IdentityAuth } = await server.ssrLoadModule("/src/IdentityAuth.tsx");
    const html = renderToString(createElement(IdentityAuth, {
      supabase: { auth: {} },
      verificationUrl: "https://product.example/verified",
      recoveryUrl: "https://product.example/reset",
    }));
    assert.match(html, /Sign in/);
    assert.match(html, /Create account/);
  } finally {
    await server.close();
  }
});
