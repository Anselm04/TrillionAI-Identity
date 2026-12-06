import {createPublicKey,verify} from "node:crypto";
import {z} from "zod";
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const version=z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const common={version:z.literal(1),issuer:z.url(),policyVersion:version,
 emailSha256:digest,accountId:z.uuid().nullable(),issuedAt:z.iso.datetime(),validUntil:z.iso.datetime()};
const age=z.strictObject({...common,kind:z.literal("age-classification"),
 classification:z.enum(["adult","minor"]),evidenceSha256:digest});
const guardian=z.strictObject({...common,kind:z.literal("guardian-authorization"),
 ageEvidenceSha256:digest,guardianEvidenceSha256:digest,consent:z.literal(true)});
export interface EligibilityTrust {
 issuer:string; policyVersion:string; ageKeyPem:string; guardianKeyPem:string;
 maxValiditySeconds:number;
}
function authenticated(raw:Buffer,signature:Buffer,pem:string){
 if(!raw.length||raw.length>8192||signature.length!==64||pem.length>2048)
   throw Error("Invalid attestation envelope");
 const key=createPublicKey(pem);
 if(key.asymmetricKeyType!=="ed25519"||!verify(null,raw,key,signature))
   throw Error("Invalid attestation signature");
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)) as unknown;
}
export function verifyEligibilityEvidence(input:{
 age:Buffer;ageSignature:Buffer;guardian?:Buffer;guardianSignature?:Buffer;
},trust:EligibilityTrust,now=Date.now()){
 const issuer=new URL(trust.issuer);
 if(issuer.protocol!=="https:"||issuer.href!==issuer.origin+"/auth/v1"||
   !version.safeParse(trust.policyVersion).success||
   !Number.isSafeInteger(trust.maxValiditySeconds)||trust.maxValiditySeconds<60||
   trust.maxValiditySeconds>31536000||!Number.isSafeInteger(now))
   throw Error("Invalid eligibility trust");
 const a=age.parse(authenticated(input.age,input.ageSignature,trust.ageKeyPem));
 function check(p:{issuer:string;policyVersion:string;issuedAt:string;validUntil:string}){
   const start=Date.parse(p.issuedAt),end=Date.parse(p.validUntil);
   if(p.issuer!==trust.issuer||p.policyVersion!==trust.policyVersion||
     !Number.isFinite(start)||!Number.isFinite(end)||start>now||end<=now||
     end-start>trust.maxValiditySeconds*1000)throw Error("Invalid attestation scope or lifetime");
 }
 check(a);
 let guardianDigest:string|null=null,validUntil=a.validUntil;
 if(a.classification==="minor"){
   if(!input.guardian||!input.guardianSignature)throw Error("Guardian proof required");
   const ageKey=createPublicKey(trust.ageKeyPem).export({type:"spki",format:"der"});
   const guardianKey=createPublicKey(trust.guardianKeyPem).export({type:"spki",format:"der"});
   if(ageKey.equals(guardianKey))throw Error("Independent guardian authority required");
   const g=guardian.parse(authenticated(input.guardian,input.guardianSignature,trust.guardianKeyPem));
   check(g);
   if(g.emailSha256!==a.emailSha256||g.accountId!==a.accountId||
     g.ageEvidenceSha256!==a.evidenceSha256||g.guardianEvidenceSha256===a.evidenceSha256)
     throw Error("Guardian proof subject mismatch");
   guardianDigest=g.guardianEvidenceSha256;
   if(Date.parse(g.validUntil)<Date.parse(validUntil))validUntil=g.validUntil;
 }else if(input.guardian||input.guardianSignature)throw Error("Unexpected guardian evidence");
 return Object.freeze({policyVersion:a.policyVersion,emailSha256:a.emailSha256,
 evidenceSha256:a.evidenceSha256,classification:a.classification,
 guardianEvidenceSha256:guardianDigest,validUntil,accountId:a.accountId});
}
