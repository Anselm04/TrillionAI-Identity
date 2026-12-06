import { createHmac } from "node:crypto";
import type { Express, RequestHandler, Response } from "express";
import { z } from "zod";
import { config } from "./config.js";
import { guard, type AuthRequest } from "./guards.js";
import { invitationDigest, issueInvitation } from "./invitations.js";
import { admin } from "./supabase.js";

export function registerRecoveryContactRoutes(app:Express,limiter:RequestHandler[]) {
  const secret=config.IDENTITY_RATE_SECRET;
  if (!config.IDENTITY_CUSTOMER_RECOVERY_CONTACTS || !secret) return;
  const root="/account/recovery-contact";
  const obfuscate=(email:string)=>createHmac("sha256",secret)
    .update("identity-recovery-contact-v1\0").update(email.trim().toLowerCase()).digest("hex");
  const protectedRoute=[...limiter,guard()];
  const operations=[
    {path:"/invite",rpc:"identity_invite_recovery_contact"},
    {path:"/accept",rpc:"identity_accept_recovery_contact"},
  ] as const;
  for (const op of operations) {
    app.post(root+op.path,protectedRoute,async(req:AuthRequest,res:Response)=>{
      const p=req.principal!;
      if (p.role!=="customer" || !("email" in p.contact)) {
        res.status(403).json({error:"recovery_contact_unavailable"}); return;
      }
      const actor={p_actor:p.uid,p_session:p.sessionId};
      const input=z.discriminatedUnion("operation",[
        z.strictObject({operation:z.literal("/invite"),body:z.strictObject({email:z.string().trim().email().max(254)})}),
        z.strictObject({operation:z.literal("/accept"),body:z.strictObject({invitation:z.string().regex(/^[A-Za-z0-9_-]{43}$/)})}),
      ]).safeParse({operation:op.path,body:req.body});
      if (!input.success) { res.status(400).json({error:"invalid_contact_request"}); return; }
      let invitation:string|undefined;
      let params:{p_contact_digest:string;p_invitation_digest:string};
      if (input.data.operation==="/invite") {
        const contactDigest=obfuscate(input.data.body.email);
        if (contactDigest===obfuscate(p.contact.email)) {
          res.status(400).json({error:"invalid_contact_request"}); return;
        }
        const issued=issueInvitation();
        invitation=issued.token;
        params={p_contact_digest:contactDigest,p_invitation_digest:issued.digest};
      } else {
        params={p_contact_digest:obfuscate(p.contact.email),p_invitation_digest:invitationDigest(input.data.body.invitation)};
      }
      const result=await admin.rpc(op.rpc,{...actor,...params}).abortSignal(AbortSignal.timeout(4000));
      if (result.error) { res.status(503).json({error:"recovery_contact_unavailable"}); return; }
      const receipt=z.uuid().safeParse(result.data);
      if (!receipt.success) { res.status(409).json({error:"recovery_contact_unavailable"}); return; }
      res.json({request_id:receipt.data,...(invitation ? {invitation} : {})});
    });
  }
  const decisions=[
    {method:"post",path:"/request-review/:id",rpc:"identity_request_contact_review",result:{recorded:true}},
    {method:"delete",path:"/:id",rpc:"identity_remove_recovery_contact",result:{removed:true}},
  ] as const;
  for (const decision of decisions) {
    app[decision.method](root+decision.path,protectedRoute,async(req:AuthRequest,res:Response)=>{
      const parsed=z.uuid().safeParse(req.params.id);
      if (!parsed.success) { res.status(400).json({error:"invalid_contact_request"}); return; }
      const p=req.principal!;
      const result=await admin.rpc(decision.rpc,{p_actor:p.uid,p_session:p.sessionId,p_request:parsed.data})
        .abortSignal(AbortSignal.timeout(4000));
      if (result.error) { res.status(503).json({error:"recovery_contact_unavailable"}); return; }
      if (result.data!==true) { res.status(409).json({error:"recovery_contact_unavailable"}); return; }
      res.json(decision.result);
    });
  }
}
