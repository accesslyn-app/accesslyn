import {authenticatedGet,authenticatedRequest} from "./apiClient";
export const directoryCategories=["hospital","clinic","pharmacy","medical_center","other"] as const;
export const directoryStatuses=["pending","verified","rejected"] as const;
export type DirectoryInput={name:string;description:string;category:typeof directoryCategories[number];address:string;latitude:number;longitude:number;status:typeof directoryStatuses[number];reason:string;confirmed_public_change:boolean};
export type ManagedFacility=Omit<DirectoryInput,"reason"|"confirmed_public_change"> & {id:string;management_version:number;created_at:string;updated_at:string};
const root="/api/v1/admin/facilities";
export function directoryPage(status:string,category:string,offset:number,signal:AbortSignal){const q=new URLSearchParams({limit:"20",offset:String(offset)});if(status!=="all")q.set("status",status);if(category!=="all")q.set("category",category);return authenticatedGet<{data:ManagedFacility[]}>(`${root}?${q}`,signal);}
export const directoryDetail=(id:string,signal:AbortSignal)=>authenticatedGet<ManagedFacility>(`${root}/${id}`,signal);
export function saveDirectory(input:DirectoryInput,signal:AbortSignal,id?:string,version?:number,requestId?:string){return authenticatedRequest<ManagedFacility>(root+(id?`/${id}`:""),signal,{method:id?"PUT":"POST",contentType:"application/json",body:JSON.stringify({...input,...(id?{expected_version:version}:{request_id:requestId})})});}
