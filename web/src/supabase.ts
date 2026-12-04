import { createClient } from "@supabase/supabase-js";
import { browserAuthProjectConfig } from "./auth-project-config";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error("Identity public auth configuration is missing");
const { providerUrl, storageKey } = browserAuthProjectConfig(url, import.meta.env.DEV);
export const supabase = createClient(providerUrl, key, {
  auth: { flowType: "pkce", detectSessionInUrl: true, autoRefreshToken: true, persistSession: true, storageKey },
});
