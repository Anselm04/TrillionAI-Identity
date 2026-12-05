const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function id(value:unknown):value is string{
  return typeof value==="string"&&value.length===36&&uuid.test(value);
}
function record(value:unknown,count:number):value is Record<string,unknown>{
  return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===count;
}
function count(value:unknown):value is number{
  return typeof value==="number"&&Number.isSafeInteger(value)&&value>=0;
}
export type RecoveryCase={
  case_id:string; case_version:number; user_id:string;
  requested_role:"customer"|"admin"|"owner"; created_at:string;
};
export function readRecoveryPage(status:number|undefined,value:unknown,after:string|null){
  if(status!==200||!record(value,2)||!Array.isArray(value.cases)||value.cases.length>25||
      (value.nextCursor!==null&&!id(value.nextCursor)))return null;
  const cases:RecoveryCase[]=[];
  let previous=after?.toLowerCase()??"";
  for(const row of value.cases){
    if(!record(row,5)||!id(row.case_id)||!id(row.user_id)||
       !count(row.case_version)||row.case_version<1||
       (row.requested_role!=="customer"&&row.requested_role!=="admin"&&row.requested_role!=="owner")||
       typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at)))return null;
    const current=row.case_id.toLowerCase();
    if(current<=previous)return null;
    previous=current;
    cases.push({case_id:current,case_version:row.case_version,user_id:row.user_id,
       requested_role:row.requested_role,created_at:row.created_at});
  }
  if(value.nextCursor!==null&&(cases.length!==25||value.nextCursor.toLowerCase()!==previous))return null;
  return {cases,nextCursor:value.nextCursor};
}
const assessments=["awaiting_independent_reviews","evidence_disputed","owner_reviewer_required",
 "independent_review_recorded","owner_recovery_requires_external_governance"] as const;
export type AssessmentStatus=typeof assessments[number];
export function readRecoveryAssessment(status:number|undefined,value:unknown){
  if(status!==200||!record(value,4)||!count(value.independentReviewCount)||
     value.unlockAuthorized!==false||value.mfaResetAuthorized!==false)return null;
  const assessment=assessments.find(a=>a===value.status);
  return assessment?{status:assessment,independentReviewCount:value.independentReviewCount}:null;
}
export function readRecoveryPreview(status:number|undefined,value:unknown){
  if(status!==200||!record(value,4)||!count(value.totpCount)||!count(value.otherFactorCount)||
      value.mfaChanged!==false||value.unlockAuthorized!==false)return null;
  return {totpCount:value.totpCount,otherFactorCount:value.otherFactorCount};
}
export function confirmedRecoveryAction(action:"review"|"approve"|"reject"|"reset",status:number|undefined,value:unknown){
  if(action==="review")return status===201&&record(value,3)&&value.recorded===true&&value.authorizationGranted===false&&value.mfaChanged===false;
  if(action==="approve")return status===201&&record(value,3)&&value.decision==="approved"&&value.mfaChanged===false&&value.unlockAuthorized===false;
  if(action==="reject")return status===200&&record(value,4)&&value.closed===true&&value.decision==="rejected"&&value.authorizationGranted===false&&value.mfaChanged===false;
  return status===200&&record(value,2)&&value.resetRecorded===true&&value.sessionsRevokedAtReset===true;
}
