import {createHash} from "node:crypto";
import {z} from "zod";
import {verifyErasureApproval} from "../src/admin-erasure-approval.js";
import {verifyErasureFinality} from "../src/admin-erasure-finality.js";
import {readProductEvidenceFile} from "../src/product-lifecycle-evidence.js";

const trustSchema=z.strictObject({issuer:z.url(),publicKeyPem:z.string().max(2048)});
const expectedSchema=z.strictObject({operationId:z.uuid(),subjectId:z.uuid(),requesterId:z.uuid(),cleanupPlanSha256:z.string().regex(/^[a-f0-9]{64}$/)});

async function main(){
 const args=process.argv.slice(2);
 if(args.length!==8||args[0]!=="--execute")throw Error("Explicit execution and seven evidence paths required");
 const [trustBytes,expectedBytes,raw,sig,finalRaw,finalSig,artifact]=await Promise.all(args.slice(1).map((path,i)=>readProductEvidenceFile(path,[8192,8192,8192,64,8192,64,1048576][i]!)));
 if(!trustBytes||!expectedBytes||!raw||!sig||!finalRaw||!finalSig||!artifact)throw Error("Missing evidence");
 const trust=trustSchema.parse(JSON.parse(trustBytes.toString("utf8")));
 const expected=expectedSchema.parse(JSON.parse(expectedBytes.toString("utf8")));
 if(process.env.IDENTITY_ERASURE_ISSUER!==trust.issuer||
 process.env.IDENTITY_ERASURE_PUBLIC_KEY_SHA256!==createHash("sha256").update(trust.publicKeyPem).digest("hex"))throw Error("Unenrolled authority");
 const approval=verifyErasureApproval(raw,sig,trust,expected);
 const finality=verifyErasureFinality(finalRaw,finalSig,artifact,trust,approval);
 const db=new URL(process.env.IDENTITY_ERASURE_DATABASE_URL??"");
 if(!["postgres:","postgresql:"].includes(db.protocol)||!db.hostname||db.search||db.hash)throw Error("Invalid operator database target");
 const {Client}=await import("pg");
 const client=new Client({connectionString:db.href,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:5000,statement_timeout:10000});
 await client.connect();
 try{
  verifyErasureApproval(raw,sig,trust,expected);
  verifyErasureFinality(finalRaw,finalSig,artifact,trust,approval);
  const args=[approval.approvalId,approval.operationId,approval.subjectId,approval.requesterId,approval.cleanupPlanSha256,createHash("sha256").update(raw).update(sig).digest("hex"),finality.packetSha256,finality.expiresAt];
  const result=await client.query("select public.identity_finalize_admin_erasure($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::text,$8::timestamptz) as deleted",args);
  if(result.rows.length!==1||result.rows[0]?.deleted!==true)throw Error("Deletion not confirmed");
  const check=await client.query("select public.identity_confirm_admin_erasure($1::uuid,$2::uuid) as confirmed",[approval.operationId,approval.subjectId]);
  if(check.rows.length!==1||check.rows[0]?.confirmed!==true)throw Error("Deletion outcome unconfirmed");
  console.info(JSON.stringify({deleted:true,confirmed:true}));
 }finally{await client.end();}
}
main().catch(()=>{console.error("Administrative erasure not confirmed. Reconcile operation before any further action.");process.exitCode=1;});
