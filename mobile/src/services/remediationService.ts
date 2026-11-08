import { authenticatedGet, authenticatedRequest } from "./apiClient";
import type { ScoreExplanation, ScoreResult } from "./scoringService";

export const statuses = ["open","assigned","in_progress","ready_for_validation","resolved","reopened","dismissed"] as const;
export const priorities = ["p0","p1","p2","p3"] as const;
export const severities = ["critical","high","medium","low"] as const;
export const evidenceTypes = ["test_result","commit_reference","pull_request","documentation","manual_verification"] as const;
export type RemediationCase = {
 id:string; title:string;description:string;status:typeof statuses[number];priority:typeof priorities[number];severity:typeof severities[number];
 owner_id:string|null;created_by:string;version:number;source_batch_id:string;source_review_item_id:string;source_feedback_id:string;source_evidence_id:string;source_issue_code:string;created_at:string;updated_at:string;
};
export type ResolutionEvidence={id:string;submitted_by:string;evidence_type:typeof evidenceTypes[number];reference:string;description:string;content_sha256:string;created_at:string};
export type Attempt={id:string;resolution_version:number;submitted_by:string;evidence_ids:string[];resolution_summary:string;created_at:string};
export type CaseDetail={case:RemediationCase;evidence:ResolutionEvidence[];attempts:Attempt[];validations:{id:string;resolution_version:number;reviewer_id:string;decision:string;reason:string;created_at:string}[];
 source:{result:ScoreResult;feedback:{id:string;revision:number;comment:string;issue_codes:string[]}};source_manifest_sha256:string;source_explanation:ScoreExplanation};
export type Metrics={total:number;dismissed:number;status_counts:Record<string,number>;priority_counts:Record<string,number>;
 resolution:{numerator:number;denominator:number;percent:number|null};reopen:{numerator:number;denominator:number;percent:number|null};validation_acceptance:{numerator:number;denominator:number;percent:number|null}};
export type Filters={status?:string;priority?:string;severity?:string;owner_id?:string;source_batch_id?:string;source_issue_code?:string};
const root="/api/v1/admin/remediations";
export async function remediationPage(filters:Filters,offset:number,signal:AbortSignal){
 const query=new URLSearchParams({limit:"20",offset:String(offset)});Object.entries(filters).forEach(([key,value])=>{if(value)query.set(key,value);});
 const [cases,metrics]=await Promise.all([authenticatedGet<{data:RemediationCase[]}>(`${root}?${query}`,signal),authenticatedGet<Metrics>(`${root}/metrics`,signal)]);
 return {cases:cases.data,metrics};
}
export const remediationDetail=(id:string,signal:AbortSignal)=>authenticatedGet<CaseDetail>(`${root}/${id}`,signal);
export const remediationEvents=(id:string,offset:number,signal:AbortSignal)=>authenticatedGet<{data:{id:string;event_type:string;previous_status:string|null;new_status:string;actor_id:string;created_at:string;details:Record<string,unknown>}[]}>(`${root}/${id}/events?limit=50&offset=${offset}`,signal);
export function remediationAction(id:string|undefined,action:string,body:unknown,signal:AbortSignal){
 return authenticatedRequest<{case_id:string;version:number;status:string}>(root+(id?`/${id}/${action}`:""),signal,{method:["assignment","priority"].includes(action)?"PATCH":"POST",contentType:"application/json",body:JSON.stringify(body)});
}
