import type { Express, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { boundedAuthProviderFetch } from "./auth-provider-fetch.js";
import { checkFreshAuthenticator } from "./authz.js";
import { checkedSessionInventory } from "./checked-session-inventory.js";
import { config } from "./config.js";
import { guard, type AuthRequest } from "./guards.js";
import { verifiedRecoveryCode } from "./mfa.js";
import { authenticatedIdentityTokenAudience, authenticatedPermanentIdentity, authenticatedSessionAssurance, authenticatedSessionId } from "./session-id.js";
import { publicAuthClient } from "./supabase.js";

const code = z.string().regex(/^[A-Za-z0-9-]{6,128}$/);
const batch = z.object({
  id:z.uuid(),type:z.literal("recovery_code"),total:z.number().int().min(1).max(100),
  remaining:z.number().int().min(0).max(100).optional(),codes:z.array(code).min(1).max(100).optional(),
});
const tokens = z.object({access_token:z.string().min(1).max(16384),refresh_token:z.string().min(1).max(4096),
  expires_at:z.number().int().positive().optional()});

export function registerRecoveryCodeRoutes(app:Express, limiter:RequestHandler[]) {
  if (!config.IDENTITY_CUSTOMER_RECOVERY_CODES) return;
  const route = "/account/mfa/recovery-codes";
  const operations = [
    {method:"get",suffix:"",action:"status"},
    {method:"post",suffix:"",action:"generate"},
    {method:"post",suffix:"/regenerate",action:"regenerate"},
    {method:"delete",suffix:"",action:"delete"},
    {method:"post",suffix:"/verify",action:"verify"},
  ] as const;

  for (const operation of operations) {
    const verify = operation.action === "verify";
    app[operation.method](route + operation.suffix, limiter, guard("customer",verify), async (req:Request,res:Response) => {
      const p = (req as AuthRequest).principal!;
      if (p.role !== "customer") { res.status(403).json({error:"recovery_codes_unavailable"}); return; }
      if (verify) {
        if (p.aal !== "aal1" || !p.totpFactorId) { res.status(409).json({error:"recovery_codes_unavailable"}); return; }
      } else {
        const proof = checkFreshAuthenticator({aal:p.aal,mfaEnrolled:Boolean(p.totpFactorId),recentMfaAt:p.recentMfaAt});
        if (!proof.ok) { res.status(proof.status).json({error:proof.code}); return; }
      }
      const input = (verify ? z.strictObject({code}) : z.strictObject({})).safeParse(req.body ?? {});
      if (!input.success) { res.status(400).json({error:"invalid_recovery_code_request"}); return; }
      const body = operation.method === "post" ? JSON.stringify(input.data) : undefined;
      const result = await fetch(config.SUPABASE_URL + "/auth/v1/factors/recovery-codes" + operation.suffix,{
        method:operation.method.toUpperCase(),body,redirect:"error",signal:AbortSignal.timeout(6000),
        headers:{apikey:config.SUPABASE_PUBLISHABLE_KEY,authorization:`Bearer ${p.token}`,"content-type":"application/json"},
      }).catch(()=>null);
      if (result?.status !== 200) {
        await result?.body?.cancel().catch(()=>undefined);
        const status = result?.status === 429 ? 429 : !result || result.status>=500 ? 503 : verify ? 401 : 409;
        res.status(status).json({error:"recovery_code_operation_unconfirmed"}); return;
      }
      const payload: unknown = await result.json().catch(()=>null);
      if (verify) {
        const parsed = tokens.safeParse(payload);
        if (!parsed.success) { res.status(502).json({error:"recovery_code_operation_unconfirmed"}); return; }
        const access = parsed.data.access_token;
        const proof = await publicAuthClient(boundedAuthProviderFetch()).auth.getUser(access).catch(()=>null);
        if (!proof || proof.error || proof.data.user?.id !== p.uid ||
            !authenticatedPermanentIdentity(access,p.uid,proof.data.user.is_anonymous) ||
            !authenticatedIdentityTokenAudience(access,p.uid) || authenticatedSessionId(access,p.uid)!==p.sessionId) {
          res.status(502).json({error:"recovery_code_operation_unconfirmed"}); return;
        }
        const assurance = authenticatedSessionAssurance(access,p.uid);
        if (assurance?.aal!=="aal2" || !verifiedRecoveryCode(assurance.methods) ||
            await checkedSessionInventory(p.uid,p.sessionId)!=="active") {
          res.status(502).json({error:"recovery_code_operation_unconfirmed"}); return;
        }
        res.json(parsed.data); return;
      }
      if (operation.action === "delete") {
        if (!z.object({id:z.uuid()}).safeParse(payload).success) {
          res.status(502).json({error:"recovery_code_operation_unconfirmed"}); return;
        }
        res.json({revoked:true}); return;
      }
      const parsed = batch.safeParse(payload);
      if (!parsed.success || (parsed.data.remaining??0) > parsed.data.total ||
          (operation.action !== "status" && (parsed.data.codes?.length !== parsed.data.total ||
            new Set(parsed.data.codes).size !== parsed.data.total))) {
        res.status(502).json({error:"recovery_code_operation_unconfirmed"}); return;
      }
      const {id,total,remaining,codes} = parsed.data;
      res.json({id,total,remaining,...(operation.action === "status" ? {} : {codes})});
    });
  }
}
