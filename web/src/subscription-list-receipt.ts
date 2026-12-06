export type Subscription = {id:string;plan:string;amountLabel:string;status:"active"|"cancelled"|"past_due";renewsAt:string|null;accessUntil:string|null;store:"direct"|"apple"|"google";manageUrl?:string};

function object(value:unknown):value is Record<string,unknown>{
  return !!value&&typeof value==="object"&&!Array.isArray(value);
}
function display(value:unknown,limit:number):value is string{
  return typeof value==="string"&&value.trim().length>0&&value.length<=limit&&!/[\x00-\x1f\x7f]/.test(value);
}
function instant(value:unknown):value is string|null{
  return value===null||(display(value,64)&&/^\d{4}-\d\d-\d\dT/.test(value)&&Number.isFinite(Date.parse(value)));
}
function safeStoreLink(value:unknown):string|undefined{
  if(!display(value,4096))return undefined;
  try{
    const url=new URL(value);
    return url.protocol==="https:"&&!url.username&&!url.password&&!url.port?url.href:undefined;
  } catch{return undefined;}
}
export function readAccountSubscriptions(status:number|undefined,value:unknown):Subscription[]|null{
  if(status!==200||!object(value)||Object.keys(value).length!==1||!Array.isArray(value.subscriptions))return null;
  const rows:Subscription[]=[];
  const seen=new Set<string>();
  const approved=new Set(["id","plan","amountLabel","status","renewsAt","accessUntil","store","manageUrl"]);
  for(const row of value.subscriptions){
    if(!object(row)||Object.keys(row).some(key=>!approved.has(key))||!display(row.id,256)||
      !display(row.plan,256)||!display(row.amountLabel,256)||!instant(row.renewsAt)||!instant(row.accessUntil)||
      (row.status!=="active"&&row.status!=="cancelled"&&row.status!=="past_due")||
      (row.store!=="direct"&&row.store!=="apple"&&row.store!=="google")||seen.has(row.id))return null;
    seen.add(row.id);
    const manageUrl=row.store==="direct"?undefined:safeStoreLink(row.manageUrl);
    rows.push({id:row.id,plan:row.plan,amountLabel:row.amountLabel,status:row.status,
      renewsAt:row.renewsAt,accessUntil:row.accessUntil,store:row.store,...(manageUrl?{manageUrl}:{})});
  }
  return rows;
}
