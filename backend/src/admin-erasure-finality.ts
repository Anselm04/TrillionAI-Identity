import { createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";
import type { ErasureApproval } from "./admin-erasure-approval.js";

const digest=z.string().regex(/^[a-f0-9]{64}$/);
const packetSchema=z.strictObject({
 version:z.literal(1), purpose:z.literal("administrative-erasure-finality"),
 issuer:z.url(), approvalId:z.uuid(), operationId:z.uuid(), subjectId:z.uuid(),
 requesterId:z.uuid(), cleanupPlanSha256:digest, evidenceSha256:digest,
 issuedAt:z.iso.datetime(), expiresAt:z.iso.datetime(),
 productCleanupComplete:z.literal(true), externalAllocationFenceActive:z.literal(true),
 billingEntitlementsExhausted:z.literal(true)
});
/** Independent operator attestation: never infer external finality from an empty local table. */
export function verifyErasureFinality(raw:Buffer,signature:Buffer,artifact:Buffer,
 trust:{issuer:string;publicKeyPem:string},approval:ErasureApproval,now=Date.now()){
 if(!Number.isSafeInteger(now)||raw.length<1||raw.length>8192||signature.length!==64||
 artifact.length<1||artifact.length>1048576||trust.publicKeyPem.length>2048)
 throw Error("Invalid finality envelope");
 const key=createPublicKey(trust.publicKeyPem);
 if(key.asymmetricKeyType!=="ed25519"||!verify(null,raw,key,signature))throw Error("Invalid finality signature");
 const p=packetSchema.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)));
 const start=Date.parse(p.issuedAt),end=Date.parse(p.expiresAt);
 if(p.issuer!==trust.issuer||p.issuer!==approval.issuer||p.approvalId!==approval.approvalId||
 p.operationId!==approval.operationId||p.subjectId!==approval.subjectId||
 p.requesterId!==approval.requesterId||p.cleanupPlanSha256!==approval.cleanupPlanSha256||
 p.evidenceSha256!==createHash("sha256").update(artifact).digest("hex")||
 !Number.isFinite(start)||!Number.isFinite(end)||start<Date.parse(approval.issuedAt)||
 start>now||end<=now||end>Date.parse(approval.expiresAt)||end-start>900000)
 throw Error("Finality scope or lifetime invalid");
 return Object.freeze({...p,packetSha256:createHash("sha256").update(raw).update(signature).digest("hex")});
}
