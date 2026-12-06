import {createHash} from "node:crypto";
import {z} from "zod";
import {verifyAdministrativeFinality} from "../src/admin-erasure-finality.js";
import {verifyErasureApproval} from "../src/admin-erasure-approval.js";
import {readProductEvidenceFile} from "../src/product-lifecycle-evidence.js";
const trustSchema=z.strictObject({issuer:z.url(),publicKeyPem:z.string().max(2048)});
const expectedSchema=z.strictObject({operationId:z.uuid(),subjectId:z.uuid(),requesterId:z.uuid(),cleanupPlanSha256:z.string().regex(/^[a-f0-9]{64}$/)});
async function main(){
 const [mode,trustPath,expectedPath,packetPath,signaturePath,...extra]=process.argv.slice(2);
 const finality=mode==="--verify-finality";
 if((!finality&&mode!=="--verify"&&mode!=="--apply"&&mode!=="--prepare"&&mode!=="--local-ready"&&mode!=="--abort")||!trustPath||!expectedPath||(mode==="--abort"?Boolean(packetPath||signaturePath):!packetPath||!signaturePath)||(finality?extra.length!==2:extra.length!==0))throw Error("Invalid arguments");
 const [trustBytes,expectedBytes,raw,signature]=await Promise.all([
 readProductEvidenceFile(trustPath,8192),readProductEvidenceFile(expectedPath,8192),
 mode==="--abort"?Promise.resolve(Buffer.alloc(0)):readProductEvidenceFile(packetPath!,8192),mode==="--abort"?Promise.resolve(Buffer.alloc(0)):readProductEvidenceFile(signaturePath!,64)]);
 const trust=trustSchema.parse(JSON.parse(trustBytes.toString("utf8")));
 const expected=expectedSchema.parse(JSON.parse(expectedBytes.toString("utf8")));
 const p=mode==="--abort"?null:verifyErasureApproval(raw,signature,trust,expected);
 if(mode==="--verify"){console.info(JSON.stringify({verified:true,recorded:false}));return;}
 if(process.env.IDENTITY_ERASURE_ISSUER!==trust.issuer||
 process.env.IDENTITY_ERASURE_PUBLIC_KEY_SHA256!==createHash("sha256").update(trust.publicKeyPem).digest("hex"))throw Error("Unenrolled authority");
 if(finality){
 if(!p)throw Error("Approval missing");
 const [systems,evidence]=await Promise.all([
   readProductEvidenceFile(extra[0]!,96_000),readProductEvidenceFile(extra[1]!,160_000)]);
 const result=verifyAdministrativeFinality(p,systems,process.env.IDENTITY_ERASURE_FINALITY_TRUST_SHA256??"",evidence);
 console.info(JSON.stringify({...result,bundleSha256:createHash("sha256").update(evidence).digest("hex"),localReadyChecked:false,deleted:false}));
 return;
 }
 const db=new URL(process.env.IDENTITY_ERASURE_DATABASE_URL??"");
 if(!["postgres:","postgresql:"].includes(db.protocol)||!db.hostname||db.search||db.hash)throw Error("Invalid operator database target");
 const {Client}=await import("pg");
 const client=new Client({connectionString:db.href,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:5000,statement_timeout:10000});
 await client.connect();
 try{
 if(mode==="--abort"){
 // The independently controlled operator may abandon an expired operation.
 // The database checks the exact consumed ledger entry and current owner.
 const result=await client.query("select public.identity_abort_admin_erasure($1::uuid,$2::uuid,$3::uuid,$4::text) as aborted",[expected.operationId,expected.subjectId,expected.requesterId,expected.cleanupPlanSha256]);
 if(result.rows.length!==1||result.rows[0]?.aborted!==true)throw Error("Abort not confirmed");
 console.info(JSON.stringify({aborted:true,deleted:false}));
 return;
 }
 if(!p)throw Error("Approval missing");
 verifyErasureApproval(raw,signature,trust,expected);
 if(mode==="--local-ready"){
 const result=await client.query("select public.identity_admin_erasure_local_ready($1::uuid,$2::uuid,$3::uuid,$4::text) as ready",[p.operationId,p.subjectId,p.requesterId,p.cleanupPlanSha256]);
 if(result.rows.length!==1||typeof result.rows[0]?.ready!=="boolean")throw Error("Readiness not confirmed");
 console.info(JSON.stringify({verified:true,localReady:result.rows[0].ready,externalCleanupConfirmed:false,deleted:false}));
 if(!result.rows[0].ready)process.exitCode=1;
 return;
 }
 if(mode==="--prepare"){
 const result=await client.query("select public.identity_prepare_admin_erasure($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text) as prepared", [p.approvalId,p.operationId,p.subjectId,p.requesterId,p.cleanupPlanSha256]);
 if(result.rows.length!==1||result.rows[0]?.prepared!==true)throw Error("Preparation not confirmed");
 console.info(JSON.stringify({verified:true,prepared:true,deleted:false}));
 return;
 }
 const result=await client.query(
 "insert into public.identity_admin_erasure_approvals(approval_id,operation_id,subject_id,requester_id,cleanup_plan_sha256,signed_packet_sha256,expires_at) select $1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::timestamptz where $7::timestamptz>clock_timestamp() and $7::timestamptz<=clock_timestamp()+interval '15 minutes' on conflict do nothing returning approval_id",
 [p.approvalId,p.operationId,p.subjectId,p.requesterId,p.cleanupPlanSha256,createHash("sha256").update(raw).update(signature).digest("hex"),p.expiresAt]);
 if(result.rows.length!==1||result.rows[0]?.approval_id!==p.approvalId)throw Error("Approval not recorded");
 }finally{await client.end();}
 console.info(JSON.stringify({verified:true,recorded:true}));
}
main().catch(()=>{console.error("Administrative erasure approval was not confirmed.");process.exitCode=1;});
