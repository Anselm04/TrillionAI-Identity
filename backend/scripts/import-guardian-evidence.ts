import {z} from "zod";
import {verifyEligibilityEvidence} from "../src/guardian-evidence.js";
import {readProductEvidenceFile} from "../src/product-lifecycle-evidence.js";
const trustSchema=z.strictObject({issuer:z.url(),policyVersion:z.string(),ageKeyPem:z.string().max(2048),
 guardianKeyPem:z.string().max(2048),maxValiditySeconds:z.number().int().min(60).max(31536000)});
async function main(){
 const [mode,trustPath,agePath,ageSigPath,guardianPath,guardianSigPath,...extra]=process.argv.slice(2);
 if((mode!=="--verify"&&mode!=="--apply")||!trustPath||!agePath||!ageSigPath||
 Boolean(guardianPath)!==Boolean(guardianSigPath)||extra.length)throw Error("Invalid arguments");
 const [trustBytes,age,ageSignature,guardian,guardianSignature]=await Promise.all([
 readProductEvidenceFile(trustPath,8192),readProductEvidenceFile(agePath,8192),readProductEvidenceFile(ageSigPath,64),
 guardianPath?readProductEvidenceFile(guardianPath,8192):undefined,
 guardianSigPath?readProductEvidenceFile(guardianSigPath,64):undefined]);
 const trust=trustSchema.parse(JSON.parse(trustBytes.toString("utf8")));
 const packet={age,ageSignature,guardian,guardianSignature};
 const decision=verifyEligibilityEvidence(packet,trust);
 if(mode==="--verify"){console.info(JSON.stringify({verified:true,recorded:false}));return;}
 if(process.env.IDENTITY_ELIGIBILITY_ISSUER!==trust.issuer||
 process.env.IDENTITY_ELIGIBILITY_POLICY_VERSION!==trust.policyVersion)throw Error("Operator scope mismatch");
 const db=new URL(process.env.IDENTITY_ELIGIBILITY_DATABASE_URL??"");
 if(!["postgres:","postgresql:"].includes(db.protocol)||!db.hostname||db.search||db.hash)throw Error("Invalid database target");
 const {Client}=await import("pg");
 const client=new Client({connectionString:db.href,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:5000,statement_timeout:10000});
 await client.connect();
 try{
  verifyEligibilityEvidence(packet,trust);
  const result=await client.query("select public.identity_record_account_eligibility($1::text,$2::text,$3::text,$4::text,$5::text,$6::timestamptz,$7::uuid) as decision",
   [decision.policyVersion,decision.emailSha256,decision.evidenceSha256,decision.classification,decision.guardianEvidenceSha256,decision.validUntil,decision.accountId]);
  if(result.rows.length!==1||!z.uuid().safeParse(result.rows[0]?.decision).success)throw Error("No confirmed decision");
 }finally{await client.end();}
 console.info(JSON.stringify({verified:true,recorded:true}));
}
main().catch(()=>{console.error("Eligibility evidence was not confirmed.");process.exitCode=1;});
