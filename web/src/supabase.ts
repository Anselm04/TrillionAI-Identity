import { resolveBrowserSessionPolicy, setBrowserSessionPreference } from "./browser-session-policy";
import { emailLinkTransport } from "./email-link-transport";
import { passwordGrantTransport } from "./password-grant-transport";
import { recoveryMailTransport } from "./recovery-mail-transport";
import { createClient } from "@supabase/supabase-js";
import { browserAuthProjectConfig } from "./auth-project-config";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error("Identity public auth configuration is missing");
const { providerUrl, storageKey } = browserAuthProjectConfig(url, import.meta.env.DEV);
export const browserSessionPolicy = resolveBrowserSessionPolicy(storageKey, () => window.sessionStorage);
export const saveBrowserSessionPreference = (keepSignedIn: boolean) =>
  setBrowserSessionPreference(storageKey, window.sessionStorage, keepSignedIn);
export const emailLinkSettings = import.meta.env.VITE_IDENTITY_EMAIL_LINK_SIGN_IN === "true"
  ? { callbackUrl: new URL("/sign-in/link", window.location.origin).href,
      apiUrl: import.meta.env.VITE_IDENTITY_API_URL, development: import.meta.env.DEV === true }
  : null;
const providerTransport = recoveryMailTransport(providerUrl, passwordGrantTransport(providerUrl));
export const supabase = createClient(providerUrl, key, {
  global: { fetch: emailLinkSettings
    ? emailLinkTransport({ providerUrl, ...emailLinkSettings, transport: providerTransport })
    : providerTransport },
  auth: {
    flowType: "pkce", detectSessionInUrl: true, autoRefreshToken: true,
    persistSession: browserSessionPolicy.persistSession, storageKey: browserSessionPolicy.storageKey,
    ...(browserSessionPolicy.mode === "tab" ? { storage: browserSessionPolicy.storage } : {}),
  },
});
