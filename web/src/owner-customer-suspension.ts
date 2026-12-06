const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export type CustomerSuspensionState = { state: "suspended"; suspension_id: string } |
  { state: "restored" | "restricted_by_provider_or_conflict" | "not_suspended_by_workflow" };
export type CustomerSuspensionAction = {action:"suspend";confirmation:"SUSPEND_CUSTOMER"} |
  {action:"restore";confirmation:"RESTORE_CUSTOMER";suspension_id:string};

export function customerSuspensionPath(input: string, ownerId: string): string | null {
  const id = input.trim().toLowerCase();
  return uuid.test(id) && id !== ownerId.toLowerCase() ? "/owner/customers/"+id+"/suspension" : null;
}

export function parseCustomerSuspension(data: unknown): CustomerSuspensionState | null {
  if (!data || typeof data !== "object" || Array.isArray(data) || !Object.hasOwn(data,"state") || !("state" in data)) return null;
  const keys=Object.keys(data).length;
  if (data.state==="suspended" && keys===2 && Object.hasOwn(data,"suspension_id") &&
      "suspension_id" in data && typeof data.suspension_id==="string" && uuid.test(data.suspension_id)) {
    return {state:"suspended",suspension_id:data.suspension_id};
  }
  if (keys===1 && (data.state==="restored" || data.state==="restricted_by_provider_or_conflict" ||
      data.state==="not_suspended_by_workflow")) return {state:data.state};
  return null;
}

export function customerSuspensionAction(state: CustomerSuspensionState): CustomerSuspensionAction | null {
  if (state.state==="suspended") return {action:"restore",confirmation:"RESTORE_CUSTOMER",suspension_id:state.suspension_id};
  if (state.state==="not_suspended_by_workflow") return {action:"suspend",confirmation:"SUSPEND_CUSTOMER"};
  return null;
}

export function verifiedCustomerSuspension(
  status:number|undefined,data:unknown,requested:"inspect"|"suspend"|"restore",
):CustomerSuspensionState|null{
  if(status!==200)return null;
  const state=parseCustomerSuspension(data);
  if(!state)return null;
  if(requested==="inspect")return state.state==="restored"?null:state;
  if(requested==="suspend")return state.state==="suspended"?state:null;
  return state.state==="restored"?state:null;
}
