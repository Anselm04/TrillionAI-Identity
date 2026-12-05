import type { ApiResult } from "./api";

const neutralEmailReceipt="If this address is eligible, an email has been requested.";
const neutralWaitlistReceipt="If eligible, your waitlist request may be reviewed.";

function confirmedReceipt(status:number,data:unknown,expected:string):boolean{
  return status===202&&typeof data==="object"&&data!==null&&!Array.isArray(data)&&
    Object.keys(data).length===1&&Object.hasOwn(data,"message")&&
    "message" in data&&data.message===expected;
}

/** Neither acknowledgement proves account existence, delivery, or access. */
export function acceptedPasswordlessEmailReceipt(status:number,data:unknown):boolean{
  return confirmedReceipt(status,data,neutralEmailReceipt);
}
export function acceptedSignupWaitlistReceipt(status:number,data:unknown):boolean{
  return confirmedReceipt(status,data,neutralWaitlistReceipt);
}

export function passwordlessEmailRequestFeedback(result: ApiResult): { allowCode: boolean; message: string } {
  if (result.ok) return {allowCode:true,message:"If eligible, check your email for the sign-in code."};
  if (result.status === 429) return {allowCode:false,message:"Too many requests. Try again later."};
  if (result.status === 0 && result.timedOut) {
    return {allowCode:true,message:"Email delivery could not be confirmed. If a code arrives, enter it below."};
  }
  return {allowCode:false,message:"Email delivery unavailable. Try again later."};
}
