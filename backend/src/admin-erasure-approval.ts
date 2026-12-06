import {createPublicKey,verify} from "node:crypto";
import {z} from "zod";
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const approval=z.strictObject({
 version:z.literal(1),purpose:z.literal("administrative-erasure"),
 issuer:z.url(),operationId:z.uuid(),subjectId:z.uuid(),requesterId:z.uuid(),
 approvalId:z.uuid(),cleanupPlanSha256:digest,issuedAt:z.iso.datetime(),expiresAt:z.iso.datetime()
});
export type ErasureApproval=z.infer<typeof approval>;
export function verifyErasureApproval(raw:Buffer,signature:Buffer,trust:{
 issuer:string;publicKeyPem:string;
},expected:{operationId:string;subjectId:string;requesterId:string;cleanupPlanSha256:string},now=Date.now()):ErasureApproval{
 const issuer=new URL(trust.issuer);
 if(issuer.protocol!=="https:"||issuer.href!==issuer.origin+"/auth/v1"||
 raw.length===0||raw.length>8192||signature.length!==64||trust.publicKeyPem.length>2048||!Number.isSafeInteger(now))
 throw Error("Invalid erasure authorization envelope");
 const key=createPublicKey(trust.publicKeyPem);
 if(key.asymmetricKeyType!=="ed25519"||!verify(null,raw,key,signature))throw Error("Invalid erasure authorization signature");
 const p=approval.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)));
 const start=Date.parse(p.issuedAt),end=Date.parse(p.expiresAt);
 if(p.issuer!==trust.issuer||p.operationId!==expected.operationId||p.subjectId!==expected.subjectId||
 p.requesterId!==expected.requesterId||p.cleanupPlanSha256!==expected.cleanupPlanSha256||
 p.requesterId===p.subjectId||!Number.isFinite(start)||!Number.isFinite(end)||start>now||
 end<=now||end-start>900000)throw Error("Erasure authorization scope or lifetime invalid");
 return Object.freeze(p);
}
