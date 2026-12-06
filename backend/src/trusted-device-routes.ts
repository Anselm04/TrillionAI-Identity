import { createPublicKey, verify } from "node:crypto";
import type { Express, RequestHandler, Response } from "express";
import { z } from "zod";
import { checkFreshAuthenticator } from "./authz.js";
import { config } from "./config.js";
import { guard, type AuthRequest, type Principal } from "./guards.js";
import { admin } from "./supabase.js";

const deviceKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const deviceSignature = z.string().regex(/^[A-Za-z0-9_-]{86}$/);
const challengeRequest = z.union([
  z.strictObject({public_key:deviceKey}),
  z.strictObject({device_id:z.uuid()}),
]);
const challengeReceipt = z.strictObject({device_id:z.uuid().nullable(),public_key:deviceKey});

function challengeText(p:Principal,id:string,deviceId:string|null) {
  return ["identity-device-proof-v1",config.SUPABASE_URL,p.uid,p.sessionId,id,deviceId??"enroll"].join("\n");
}
function signedChallenge(key:string,signature:string,message:string) {
  try {
    const proof=Buffer.from(signature,"base64url");
    if (proof.toString("base64url")!==signature ||
        Buffer.from(key,"base64url").toString("base64url")!==key) return false;
    const publicKey=createPublicKey({key:{kty:"OKP",crv:"Ed25519",x:key},format:"jwk"});
    return verify(null,Buffer.from(message,"utf8"),publicKey,proof);
  } catch { return false; }
}
const recentTotp = (p:Principal) => checkFreshAuthenticator({
  aal:p.aal,mfaEnrolled:Boolean(p.totpFactorId),recentMfaAt:p.recentMfaAt,
}).ok;
const binding = (p:Principal) => ({p_user:p.uid,p_session:p.sessionId});
const deadline = () => AbortSignal.timeout(4000);

export function registerTrustedDeviceRoutes(app:Express,limiter:RequestHandler[]) {
  const lifetime=config.IDENTITY_TRUSTED_DEVICE_LIFETIME;
  if (!lifetime) return;
  const root="/account/trusted-devices";
  const protectedRoute=[...limiter,guard()];
  app.post(root+"/challenge",protectedRoute,async(req:AuthRequest,res:Response)=>{
    const p=req.principal!;
    const input=challengeRequest.safeParse(req.body);
    if (!input.success) { res.status(400).json({error:"invalid_device_request"}); return; }
    const deviceId="device_id" in input.data ? input.data.device_id : null;
    const key="public_key" in input.data ? input.data.public_key : null;
    if (p.role!=="customer" || (!deviceId && !recentTotp(p))) {
      res.status(403).json({error:"device_challenge_unavailable"}); return;
    }
    const result=await admin.rpc("identity_request_trusted_device",{
      ...binding(p),p_device:deviceId,p_key:key,
    }).abortSignal(deadline());
    if (result.error) { res.status(503).json({error:"device_challenge_unavailable"}); return; }
    const id=z.uuid().safeParse(result.data);
    if (!id.success) { res.status(409).json({error:"device_challenge_unavailable"}); return; }
    res.json({challenge_id:id.data,message:challengeText(p,id.data,deviceId)});
  });
  app.post(root+"/verify",protectedRoute,async(req:AuthRequest,res:Response)=>{
    const p=req.principal!;
    const input=z.strictObject({challenge_id:z.uuid(),signature:deviceSignature}).safeParse(req.body);
    if (!input.success) { res.status(400).json({error:"invalid_device_request"}); return; }
    if (p.role!=="customer") { res.status(403).json({error:"device_proof_unavailable"}); return; }
    const params={...binding(p),p_challenge:input.data.challenge_id};
    const challenge=await admin.rpc("identity_read_trusted_device_challenge",params).abortSignal(deadline());
    if (challenge.error) { res.status(503).json({error:"device_proof_unavailable"}); return; }
    const pending=challengeReceipt.safeParse(challenge.data);
    if (!pending.success || (!pending.data.device_id && !recentTotp(p)) ||
        !signedChallenge(pending.data.public_key,input.data.signature,challengeText(p,input.data.challenge_id,pending.data.device_id))) {
      res.status(401).json({error:"device_proof_unavailable"}); return;
    }
    const result=await admin.rpc("identity_complete_trusted_device",{
      ...params,p_lifetime_seconds:lifetime,
    }).abortSignal(deadline());
    if (result.error) { res.status(503).json({error:"device_proof_unavailable"}); return; }
    const id=z.uuid().safeParse(result.data);
    if (!id.success) { res.status(409).json({error:"device_proof_unavailable"}); return; }
    res.json({device_id:id.data});
  });
  app.get(root,protectedRoute,async(req:AuthRequest,res:Response)=>{
    const p=req.principal!;
    if (p.role!=="customer") { res.status(403).json({error:"devices_unavailable"}); return; }
    const result=await admin.rpc("identity_list_trusted_devices",binding(p)).abortSignal(deadline());
    const parsed=z.array(z.strictObject({device_id:z.uuid(),expires_at:z.iso.datetime({offset:true})})).max(16).safeParse(result.data);
    if (result.error || !parsed.success) { res.status(503).json({error:"devices_unavailable"}); return; }
    res.json({devices:parsed.data});
  });
  app.delete(root+"/:id",protectedRoute,async(req:AuthRequest,res:Response)=>{
    const p=req.principal!;
    const id=z.uuid().safeParse(req.params.id);
    if (!id.success) { res.status(400).json({error:"invalid_device_request"}); return; }
    if (p.role!=="customer") { res.status(403).json({error:"device_revocation_unavailable"}); return; }
    const result=await admin.rpc("identity_revoke_trusted_device",{...binding(p),p_device:id.data}).abortSignal(deadline());
    if (result.error || typeof result.data!=="boolean") { res.status(503).json({error:"device_revocation_unavailable"}); return; }
    if (!result.data) { res.status(404).json({error:"device_revocation_unavailable"}); return; }
    res.json({revoked:true});
  });
}
