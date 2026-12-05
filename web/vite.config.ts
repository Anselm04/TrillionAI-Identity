import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const scriptPolicy = "script-src 'self'; object-src 'none'; base-uri 'none'";
const staticAssetHeaders = { "X-Content-Type-Options": "nosniff" };

// Opt-in contract for a dedicated reference host. Emitting it does not
// configure a CDN, change Vite development, or affect a host using the SDK.
const responsePolicy = {
  html: {
    ...staticAssetHeaders,
    "Content-Security-Policy": `${scriptPolicy}; frame-ancestors 'none'`,
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
  },
  staticAssets: staticAssetHeaders,
};

// Only the built reference document owns this static policy. Dev React
// refresh and any application embedding the Identity SDK have their own HTML.
const referenceScriptPolicy: Plugin = {
  name: "identity-production-script-policy",
  apply: "build",
  transformIndexHtml() {
    return [{
      tag: "meta",
      injectTo: "head-prepend",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: scriptPolicy,
      },
    }];
  },
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "identity-response-headers.json",
      source: JSON.stringify(responsePolicy, null, 2) + "\n",
    });
  },
};

export default defineConfig({ plugins: [react(), referenceScriptPolicy], server: { port: 5173 } });
