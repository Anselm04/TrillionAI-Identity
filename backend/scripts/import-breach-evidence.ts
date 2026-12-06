import { z } from "zod";
import { ingestBreachPacket, verifyBreachPacket } from "../src/breach-feed.js";
import { readProductEvidenceFile } from "../src/product-lifecycle-evidence.js";

const trustSchema=z.strictObject({
  source:z.string(),issuer:z.url(),publicKeyPem:z.string().max(2048),
  maxAgeSeconds:z.number().int().min(60).max(31536000),
});
async function main(){
  const [mode,trustPath,packetPath,signaturePath,...extra]=process.argv.slice(2);
  if ((mode!=="--verify" && mode!=="--apply") || !trustPath || !packetPath || !signaturePath || extra.length)
    throw Error("Invalid arguments");
  const [trustBytes,raw,signature]=await Promise.all([
    readProductEvidenceFile(trustPath,4096),readProductEvidenceFile(packetPath,8192),
    readProductEvidenceFile(signaturePath,64),
  ]);
  const trust=trustSchema.parse(JSON.parse(trustBytes.toString("utf8")));
  verifyBreachPacket(raw,signature,trust);
  if(mode==="--verify"){
    console.info(JSON.stringify({verified:true,recorded:false}));
    return;
  }
  if(process.env.IDENTITY_BREACH_ISSUER!==trust.issuer)
    throw Error("Issuer mismatch");
  const db=new URL(process.env.IDENTITY_BREACH_DATABASE_URL??"");
  if(!["postgres:","postgresql:"].includes(db.protocol)||!db.hostname||db.search||db.hash)
    throw Error("Invalid database target");
  const {Client}=await import("pg");
  const client=new Client({connectionString:db.href,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:5000,statement_timeout:10000});
  await client.connect();
  try{
    await ingestBreachPacket(raw,signature,trust,async(userId,source,digest,observedAt)=>{
      const result=await client.query("select public.identity_record_credential_breach($1::uuid,$2::text,$3::text,$4::timestamptz) as recorded",[userId,source,digest,observedAt]);
      return result.rows.length===1 && result.rows[0]?.recorded===true;
    });
  }finally{await client.end();}
  console.info(JSON.stringify({verified:true,recorded:true}));
}
main().catch(()=>{
  console.error("Breach evidence was not confirmed. Check operator trust, expiry, scope and registry.");
  process.exitCode=1;
});
