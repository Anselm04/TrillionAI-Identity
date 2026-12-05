type Grant={subscriptionId:string;plan:string;accessUntil:string};
export type Entitlements={active:boolean;grants:Grant[]};

function exact(value:unknown,count:number):value is Record<string,unknown>{
  return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===count;
}
function text(value:unknown,limit:number):value is string{
  return typeof value==="string"&&value.trim().length>0&&value.length<=limit&&!/[\x00-\x1f\x7f]/.test(value);
}
export function readBillingEntitlements(status:number|undefined,value:unknown):Entitlements|null{
  if(status!==200||!exact(value,2)||typeof value.active!=="boolean"||!Array.isArray(value.grants)||
    value.active!==(value.grants.length>0))return null;
  const grants:Grant[]=[];
  const seen=new Set<string>();
  for(const row of value.grants){
    if(!exact(row,3)||!text(row.subscriptionId,256)||!text(row.plan,256)||
       !text(row.accessUntil,64)||!/^\d{4}-\d\d-\d\dT/.test(row.accessUntil)||
       !Number.isFinite(Date.parse(row.accessUntil))||seen.has(row.subscriptionId))return null;
    seen.add(row.subscriptionId);
    grants.push({subscriptionId:row.subscriptionId,plan:row.plan,accessUntil:row.accessUntil});
  }
  return {active:value.active,grants};
}
export function readCheckoutPlans(status:number|undefined,value:unknown):{id:string}[]|null{
  if(status!==200||!exact(value,1)||!Array.isArray(value.plans))return null;
  const plans:{id:string}[]=[];
  const seen=new Set<string>();
  for(const plan of value.plans){
    if(!exact(plan,1)||!text(plan.id,64)||seen.has(plan.id))return null;
    seen.add(plan.id);plans.push({id:plan.id});
  }
  return plans;
}

export function readCheckoutDestination(status:number|undefined,value:unknown):URL|null{
  if(status!==201||!exact(value,1)||!text(value.url,4096))return null;
  try{
    const url=new URL(value.url);
    return url.protocol==="https:"&&url.hostname==="checkout.stripe.com"&&
      !url.username&&!url.password&&!url.port ? url : null;
  }catch{return null;}
}
