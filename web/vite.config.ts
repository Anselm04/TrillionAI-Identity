import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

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
        content: "script-src 'self'; object-src 'none'; base-uri 'none'",
      },
    }];
  },
};

export default defineConfig({ plugins: [react(), referenceScriptPolicy], server: { port: 5173 } });
