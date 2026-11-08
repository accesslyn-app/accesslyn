import {authenticatedGet,authenticatedRequest} from "./apiClient";
import type {ManagedFacility} from "./facilityManagementService";
export type QualityFinding={id:string;run_id:string;facility_id:string;candidate_facility_id:string|null;rule_code:string;severity:string;status:string;version:number;facility_version:number;candidate_version:number|null;explanation:Record<string,unknown>;stale:boolean;facility:ManagedFacility|null;candidate:ManagedFacility|null};
export type QualityPreview={policy_version:string;input_fingerprint:string;evaluated_count:number;finding_count:number;findings:{facility_id:string;rule_code:string;severity:string;explanation:Record<string,unknown>}[]};
export type QualityRun={id:string;policy_version:string;input_fingerprint:string;status:string;evaluated_count:number;finding_count:number;created_at:string};
const root="/api/v1/admin/facility-quality";
export const previewQuality=(signal:AbortSignal)=>qualityAction<QualityPreview>("preview",{},signal);
export function qualityAction<T=unknown>(path:string,body:unknown,signal:AbortSignal){return authenticatedRequest<T>(`${root}/${path}`,signal,{method:"POST",contentType:"application/json",body:JSON.stringify(body)});}
export const qualityFindings=(status:string,severity:string,offset:number,signal:AbortSignal)=>{const q=new URLSearchParams({limit:"20",offset:String(offset)});if(status!=="all")q.set("status",status);if(severity!=="all")q.set("severity",severity);return authenticatedGet<{data:QualityFinding[]}>(`${root}/findings?${q}`,signal);};
export const qualityDuplicates=(offset:number,signal:AbortSignal)=>authenticatedGet<{data:QualityFinding[]}>(`${root}/duplicates?limit=20&offset=${offset}`,signal);
export const qualityDetail=(id:string,offset:number,signal:AbortSignal)=>authenticatedGet<{finding:QualityFinding;events:{id:string;event_type:string;reason:string;metadata:Record<string,unknown>;created_at:string}[]}>(`${root}/findings/${id}?limit=20&offset=${offset}`,signal);
export const qualityRuns=(offset:number,signal:AbortSignal)=>authenticatedGet<{data:QualityRun[]}>(`${root}/runs?limit=20&offset=${offset}`,signal);
export const qualityRunDetail=(id:string,offset:number,signal:AbortSignal)=>authenticatedGet<{run:QualityRun;data:QualityFinding[]}>(`${root}/runs/${id}?limit=20&offset=${offset}`,signal);
export const qualityMetrics=(signal:AbortSignal)=>authenticatedGet<{runs:number;by_status:Record<string,number>;by_severity:Record<string,number>}>(`${root}/metrics`,signal);
