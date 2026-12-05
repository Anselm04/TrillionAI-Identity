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

// Prevent a misplaced Supabase server key from reaching a reference browser
// build (or its development server) via Vite's resolved public environment.
function isPrivilegedSupabaseKey(value: string): boolean {
  if (value.startsWith("sb_secret_")) return true;
  const parts = value.split(".");
  const payload = parts[1];
  if (parts.length !== 3 || !payload || !/^[A-Za-z0-9_-]+$/.test(payload)) return false;
  try {
    const role = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")))?.role;
    // Classification only. The provider, not this code, validates credentials.
    return role === "service_role" || role === "supabase_admin";
  } catch {
    return false;
  }
}

const referencePublicKeyBoundary: Plugin = {
  name: "identity-reference-public-key-boundary",
  configResolved(config) {
    const key = config.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (typeof key === "string" && isPrivilegedSupabaseKey(key.trim())) {
      throw new Error("VITE_SUPABASE_PUBLISHABLE_KEY must not contain a privileged Supabase key.");
    }
  },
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

export default defineConfig({ plugins: [react(), referencePublicKeyBoundary, referenceScriptPolicy], server: { port: 5173 } });
