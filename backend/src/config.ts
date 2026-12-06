import "dotenv/config";
import { z } from "zod";
import { privilegedNetworkPolicy } from "./privileged-network.js";
import { supabaseKeyRole } from "./supabase-key-role.js";

const httpUrl = z.string().transform((input, ctx) => {
  const authority = /^https?:\/\/([^/]+)/i.exec(input)?.[1];
  if (!authority || authority.includes("@") || /[\s?#\\*]/.test(input) || !URL.canParse(input)) {
    ctx.addIssue({ code: "custom", message: "Use an HTTP(S) URL without credentials, query, or fragment" });
    return z.NEVER;
  }
  return new URL(input);
});
const endpoint = (url: URL) => url.href.replace(/\/+$/, "");
const webOrigin = httpUrl.refine(url => url.pathname === "/", "Use only a web origin").transform(url => url.origin);

export const config = z.object({
  SUPABASE_URL: httpUrl.refine(url => url.protocol === "https:", "Use an HTTPS Supabase URL").transform(endpoint),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(8),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(8),
  APP_URL: httpUrl.transform(endpoint),
  ALLOWED_ORIGINS: z.string().default("").transform(input => input.split(",").map(value => value.trim()).filter(Boolean))
    .pipe(z.array(webOrigin)),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(3).default(0),
  IDENTITY_PRIVILEGED_NETWORKS: z.string().default("").transform((value,ctx)=>{
    try { return privilegedNetworkPolicy(value); }
    catch {
      ctx.addIssue({code:"custom",message:"Use explicit IPv4 or IPv6 CIDRs for privileged networks."});
      return z.NEVER;
    }
  }),
  IDENTITY_CUSTOMER_SUPPORT_VIEW: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_READINESS_EVENTS: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_SESSION_INVENTORY_METADATA: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_DATABASE_ACCESS_WINDOWS: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_DOMAIN_JOIN_REVIEW: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_DOMAIN_JOIN_INTAKE: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_SOCIAL_UNLINK: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_SIGNUP_WAITLIST: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_OWNER_SIGNUP_WAITLIST_REVIEW: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_OWNER_SIGNUP_WAITLIST_DECISION: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_OWNER_CUSTOMER_SUSPENSION: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_CUSTOMER_DEACTIVATION: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_CUSTOMER_SOFT_DELETION: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_OWNER_CUSTOMER_LOOKUP: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_POLICY_RECEIPTS: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_EMAIL_LINK_SIGN_IN: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_OWNER_EMAIL_RECOVERY: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  IDENTITY_ALLOW_PHONE_ONLY: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_CUSTOMER_SMS_MFA: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_LOGIN_DENIAL_SIGNAL: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_CUSTOMER_USERNAME: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_CUSTOMER_RECOVERY_CODES: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_CUSTOMER_RECOVERY_CONTACTS: z.enum(["true","false"]).default("false").transform(value => value === "true"),
  IDENTITY_TRUSTED_DEVICE_LIFETIME: z.string().regex(/^[0-9]{1,7}$/).transform(Number)
    .pipe(z.number().int().min(3600).max(7776000)).optional(),
  IDENTITY_RATE_MODE: z.enum(["local","shared"]).default("local"),
  IDENTITY_RATE_SECRET: z.string().min(32).optional(),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),
}).superRefine((settings, ctx) => {
  if (supabaseKeyRole(settings.SUPABASE_PUBLISHABLE_KEY) === "privileged") {
    ctx.addIssue({code:"custom",path:["SUPABASE_PUBLISHABLE_KEY"],
      message:"The public Supabase client cannot use a privileged key"});
  }
  if (supabaseKeyRole(settings.SUPABASE_SERVICE_ROLE_KEY) === "public") {
    ctx.addIssue({code:"custom",path:["SUPABASE_SERVICE_ROLE_KEY"],
      message:"Never use a public API key as the privileged service-role key"});
  }
  if (settings.SUPABASE_PUBLISHABLE_KEY === settings.SUPABASE_SERVICE_ROLE_KEY) {
    ctx.addIssue({ code: z.ZodIssueCode.custom,
      message: "Never use a public API key as the privileged service-role key",
      path: ["SUPABASE_SERVICE_ROLE_KEY"] });
  }
  if(settings.IDENTITY_RATE_MODE==="shared"&&!settings.IDENTITY_RATE_SECRET)ctx.addIssue({code:z.ZodIssueCode.custom,path:["IDENTITY_RATE_SECRET"],message:"Shared rate limiting requires a common server-only secret"});
  if (settings.IDENTITY_LOGIN_DENIAL_SIGNAL && settings.IDENTITY_RATE_MODE !== "shared") {
    ctx.addIssue({code:z.ZodIssueCode.custom,path:["IDENTITY_RATE_MODE"],message:"Password denial signal requires shared rate limiting"});
  }
  if (settings.IDENTITY_CUSTOMER_USERNAME && settings.IDENTITY_RATE_MODE !== "shared") {
    ctx.addIssue({code:"custom",path:["IDENTITY_RATE_MODE"],message:"Customer usernames require shared rate limiting"});
  }
  if (settings.IDENTITY_CUSTOMER_RECOVERY_CONTACTS && settings.IDENTITY_RATE_MODE !== "shared") {
    ctx.addIssue({code:"custom",path:["IDENTITY_RATE_MODE"],message:"Recovery contacts require shared rate limiting"});
  }
  if ((settings.IDENTITY_CUSTOMER_DEACTIVATION || settings.IDENTITY_CUSTOMER_SOFT_DELETION) &&
      !settings.IDENTITY_OWNER_CUSTOMER_SUSPENSION) {
    ctx.addIssue({code:"custom",path:["IDENTITY_OWNER_CUSTOMER_SUSPENSION"],
      message:"Reversible customer account holds require the owner restoration endpoint"});
  }
  if (settings.IDENTITY_DOMAIN_JOIN_REVIEW && !settings.IDENTITY_DOMAIN_JOIN_INTAKE) {
    ctx.addIssue({code:z.ZodIssueCode.custom,path:["IDENTITY_DOMAIN_JOIN_REVIEW"],message:"Domain join review requires domain join intake"});
  }
  if (settings.IDENTITY_SIGNUP_WAITLIST && settings.IDENTITY_RATE_MODE !== "shared") {
    ctx.addIssue({code:z.ZodIssueCode.custom,path:["IDENTITY_RATE_MODE"],message:"Signup waitlist requires shared rate limiting"});
  }
  if (process.env.NODE_ENV === "production") {
    if(settings.IDENTITY_RATE_MODE!=="shared")ctx.addIssue({code:z.ZodIssueCode.custom,path:["IDENTITY_RATE_MODE"],message:"Production requires shared rate limiting"});
    const urls = [settings.APP_URL, ...settings.ALLOWED_ORIGINS];
    for (const origin of urls) {
      try {
        if (new URL(origin).protocol !== "https:") throw Error("not HTTPS");
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom,
          message: "Production web origins must be valid HTTPS URLs",
          path: ["ALLOWED_ORIGINS"] });
      }
    }
  }
}).parse(process.env);
