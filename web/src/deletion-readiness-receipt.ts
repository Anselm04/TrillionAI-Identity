type Conflict = {id:string;name:string};

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function object(value:unknown,keys:number):value is Record<string,unknown>{
  return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===keys;
}
export function readDeletionReadiness(status:number|undefined,value:unknown){
  if(status!==200||!object(value,5)||!Array.isArray(value.ownershipConflicts)||
    typeof value.productCleanupPending!=="boolean"||typeof value.billingConnected!=="boolean"||
    typeof value.canRequestDeletion!=="boolean")return null;
  const acknowledgement=value.storeAcknowledgementRequired;
  if(value.billingConnected?typeof acknowledgement!=="boolean":acknowledgement!==null)return null;
  const ownershipConflicts:Conflict[]=[];
  const seen=new Set<string>();
  for(const item of value.ownershipConflicts){
    if(!object(item,2)||typeof item.id!=="string"||item.id.length!==36||!uuid.test(item.id)||
       typeof item.name!=="string"||item.name.trim().length===0||item.name.length>200)return null;
    const id=item.id.toLowerCase();
    if(seen.has(id))return null;
    seen.add(id);ownershipConflicts.push({id,name:item.name});
  }
  if(value.canRequestDeletion&&(!value.billingConnected||value.productCleanupPending||ownershipConflicts.length>0))return null;
  return {ownershipConflicts,productCleanupPending:value.productCleanupPending,
    billingConnected:value.billingConnected,storeAcknowledgementRequired:acknowledgement as boolean|null,
    canRequestDeletion:value.canRequestDeletion};
}
