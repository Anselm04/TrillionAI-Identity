type Scope = "others" | "global";
export type ConfirmedSignOut = "superseded" | "others" | "global" | "local-unconfirmed";

/** Coordinates UI cleanup, not authorization. The API and the two
 * callbacks must remain scoped to the login that requested sign-out. */
export async function confirmScopedSignOut({
  scope,isCurrent,request,clearLocal,
}:{
  scope:Scope;
  isCurrent:()=>boolean;
  request:(scope:Scope)=>Promise<unknown>;
  clearLocal:()=>Promise<void>;
}):Promise<ConfirmedSignOut>{
  if(scope!=="others"&&scope!=="global")throw Error("Unexpected sign-out scope.");
  if(!isCurrent())return "superseded";
  const receipt=await request(scope);
  if(!isCurrent())return "superseded";
  if(typeof receipt!=="object"||receipt===null||!("scope" in receipt)||receipt.scope!==scope) {
    throw Error("The requested sign-out could not be confirmed.");
  }
  if(scope==="others")return "others";
  try{await clearLocal();return "global";}
  catch{return "local-unconfirmed";}
}
