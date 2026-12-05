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

// Format classification only. A public-looking value is still verified
// by Supabase; this prevents unknown secrets being shipped as browser env.
function supabaseKeyKind(input: string): "public" | "privileged" | "unsupported" {
  const key = input.trim();
  if (key.startsWith("sb_secret_")) return "privileged";
  if (key === input && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return "public";
  const parts = key.split(".");
  const payload = parts[1];
  if (parts.length !== 3 || !payload || payload.length > 8_192 ||
      !parts.every(part=>/^[A-Za-z0-9_-]+$/.test(part))) return "unsupported";
  try {
    const role = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")))?.role;
    if (role === "service_role" || role === "supabase_admin") return "privileged";
    return key === input && role === "anon" ? "public" : "unsupported";
  } catch {
    return "unsupported";
  }
}

const referencePublicKeyBoundary: Plugin = {
  name: "identity-reference-public-key-boundary",
  configResolved(config) {
    const key = config.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (typeof key !== "string" || key === "") return;
    const kind = supabaseKeyKind(key);
    if (kind === "privileged") {
      throw new Error("VITE_SUPABASE_PUBLISHABLE_KEY must not contain a privileged Supabase key.");
    }
    if (config.command === "build" && kind !== "public") {
      throw new Error("VITE_SUPABASE_PUBLISHABLE_KEY must use a documented Supabase public key format.");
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
