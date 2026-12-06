/** Single-flight dependency readiness. A timed-out non-cooperative probe
 * retains its slot until settlement: repeated requests cannot pile up work.
 * No result is cached beyond the active probe; liveness is independent. */
export function createReadinessCheck(probe:(signal:AbortSignal)=>Promise<boolean>,deadlineMs=2000,observed?:(ready:boolean)=>void){
 if(!Number.isSafeInteger(deadlineMs)||deadlineMs<=0)throw Error("invalid_readiness_deadline");
 let active:Promise<boolean>|null=null;
 return function check():Promise<boolean>{
  if(active)return active;
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>;
  let timedOut=false;
  const deadline=new Promise<boolean>(resolve=>{
   timer=setTimeout(()=>{timedOut=true;resolve(false);controller.abort();},deadlineMs);
  });
  const work=Promise.resolve().then(()=>probe(controller.signal)).then(ok=>!timedOut&&ok===true,()=>false);
  const result=Promise.race([deadline,work]).then(ready=>{
   try { observed?.(ready); } catch { /* telemetry cannot alter readiness */ }
   return ready;
  });
  active=result;
  void work.then(()=>{
   clearTimeout(timer);
   if(active===result)active=null;
  });
  return result;
 };
}

/** The Auth health endpoint returns a small JSON GoTrue service receipt.
 * A proxy placeholder, empty success, or partial response isn't readiness. */
export async function authHealthReceipt(response: Response): Promise<boolean> {
 const body=response.body;
 if(!body)return false;
 const mime=response.headers.get("content-type")?.split(";",1)[0]?.trim().toLowerCase();
 if(response.status!==200||mime!=="application/json"){
  void body.cancel().catch(()=>{});
  return false;
 }
 const reader=body.getReader();
 const limit=4096;
 const decoder=new TextDecoder("utf-8",{fatal:true});
 try{
  let size=0;
  let text="";
  for(;;){
   const part=await reader.read();
   if(part.done)break;
   size+=part.value.byteLength;
   if(size>limit)return false;
   text+=decoder.decode(part.value,{stream:true});
  }
  const value:unknown=JSON.parse(text+decoder.decode());
  return !!value&&typeof value==="object"&&!Array.isArray(value)&&
    "name" in value&&value.name==="GoTrue"&&
    "version" in value&&typeof value.version==="string";
 }catch{return false;}
 finally{
  void reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
}
