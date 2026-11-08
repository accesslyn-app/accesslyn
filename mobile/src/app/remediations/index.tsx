import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator,Text } from "react-native";
import { Action,Field,Notice } from "@/components/auth/AuthUI";
import { AppCard,AppScreen,appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { Choice,useReviewAction } from "@/components/scoring/ReviewUI";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { isFacilityId } from "@/services/mapService";
import { priorities,remediationAction,remediationPage,severities,statuses,type Filters,type Metrics } from "@/services/remediationService";
import { issueCodes } from "@/services/scoringReviewService";

export function RemediationMetrics({metrics}:{metrics:Metrics}){
 return <AppCard title="Remediation workflow metrics"><Text style={styles.body}>Total {metrics.total} · Dismissed {metrics.dismissed}</Text>
  {([ ["Resolution",metrics.resolution],["Reopen",metrics.reopen],["Validation acceptance",metrics.validation_acceptance] ] as const).map(([label,value])=><Text key={label} style={styles.body}>{label}: {value.percent===null?"Unavailable":`${value.percent}%`} ({value.numerator}/{value.denominator})</Text>)}
  <Text style={styles.body}>By status: {Object.entries(metrics.status_counts).map(([key,count])=>`${key}: ${count}`).join(" · ")||"No cases"}</Text>
  <Text style={styles.body}>By priority: {Object.entries(metrics.priority_counts).map(([key,count])=>`${key}: ${count}`).join(" · ")||"No cases"}</Text>
  <Text style={styles.body}>Workflow judgments only; these are not facility accessibility ratings.</Text>
 </AppCard>;
}
export default function Remediations(){
 const params=useLocalSearchParams<{feedback?:string;issue?:string}>();
 const [feedback,setFeedback]=useState(params.feedback??"");const [issue,setIssue]=useState(params.issue??"OTHER");
 const [title,setTitle]=useState("");const [description,setDescription]=useState("");
 const [severity,setSeverity]=useState<typeof severities[number]>("medium");const [priority,setPriority]=useState<typeof priorities[number]>("p2");
 const [filters,setFilters]=useState<Filters>({});const [draft,setDraft]=useState<Filters>({});const [offset,setOffset]=useState(0);
 const load=useCallback((signal:AbortSignal)=>remediationPage(filters,offset,signal),[filters,offset]);const {result,retry}=useBackendRequest(load);const action=useReviewAction(retry, "Case version or state changed. Refresh and inspect the latest case before trying again.");
 const validFilters=(!draft.owner_id||isFacilityId(draft.owner_id))&&(!draft.source_batch_id||isFacilityId(draft.source_batch_id));
 return <AppScreen admin title="Remediation tracker" description="Track finalized review issues. Resolution requires independent validation; scores and public data stay unchanged.">
  <WorkspaceLink href="/(admin)/dashboard" label="Admin Overview"/><WorkspaceLink href="/scoring-reviews" label="Scoring quality reviews"/>{action.notice}
  <AppCard title="Create case from frozen feedback">
   <Field label="Source feedback UUID" value={feedback} onChangeText={setFeedback} autoCapitalize="none"/>
   <Choice label="Source issue" value={issue} options={issueCodes} onChange={setIssue}/>
   <Field label="Case title" value={title} onChangeText={setTitle} maxLength={200}/><Field label="Problem and expected behavior" value={description} onChangeText={setDescription} maxLength={2000} multiline/>
   <Choice label="Severity" value={severity} options={severities} onChange={setSeverity}/><Choice label="Priority" value={priority} options={priorities} onChange={setPriority}/>
   <Text style={styles.body}>The issue must occur in the exact feedback revision frozen in finalized review evidence. No case is generated automatically.</Text>
   {isFacilityId(feedback)&&title.trim()&&description.trim()?<Action label="Create remediation case" busy={action.busy} onPress={()=>void action.run(signal=>remediationAction(undefined,"",{source_feedback_id:feedback,source_issue_code:issue,title,description,severity,priority},signal))}/>:null}
  </AppCard>
  <AppCard title="Filter cases">
   <Choice label="Status filter" value={draft.status??"all"} options={["all",...statuses]} onChange={status=>setDraft({...draft,status:status==="all"?undefined:status})}/>
   <Choice label="Priority filter" value={draft.priority??"all"} options={["all",...priorities]} onChange={priority=>setDraft({...draft,priority:priority==="all"?undefined:priority})}/>
   <Choice label="Severity filter" value={draft.severity??"all"} options={["all",...severities]} onChange={severity=>setDraft({...draft,severity:severity==="all"?undefined:severity})}/>
   <Choice label="Issue filter" value={draft.source_issue_code??"all"} options={["all",...issueCodes]} onChange={source_issue_code=>setDraft({...draft,source_issue_code:source_issue_code==="all"?undefined:source_issue_code})}/>
   <Field label="Owner UUID filter" value={draft.owner_id??""} onChangeText={owner_id=>setDraft({...draft,owner_id})}/><Field label="Source batch UUID filter" value={draft.source_batch_id??""} onChangeText={source_batch_id=>setDraft({...draft,source_batch_id})}/>
   {validFilters?<Action secondary label="Apply case filters" onPress={()=>{setOffset(0);setFilters({...draft});}}/>:<Notice error text="Use valid owner and batch UUIDs."/>}
  </AppCard>
  <Action secondary label="Refresh remediation cases" onPress={retry}/>
  {result.kind==="loading"&&<ActivityIndicator accessibilityLabel="Loading remediation cases"/>}{result.kind==="error"&&<Notice error text={result.message}/>}
  {result.kind==="success"&&<><RemediationMetrics metrics={result.data.metrics}/>{!result.data.cases.length&&<Text style={styles.body}>No remediation cases on this page.</Text>}
   {result.data.cases.map(c=><AppCard key={c.id} title={`${c.title} · ${c.status}`}><Text style={styles.body}>{c.priority} · {c.severity} · Owner {c.owner_id??"Unassigned"} · {c.source_issue_code}</Text><Text style={styles.body}>Source batch {c.source_batch_id}</Text><WorkspaceLink href={{pathname:"/remediations/[id]",params:{id:c.id}}} label={`Inspect ${c.title}`}/></AppCard>)}
   {offset>0&&<Action secondary label="Newer cases" onPress={()=>setOffset(offset-20)}/>}{result.data.cases.length===20&&offset<10000&&<Action secondary label="Older cases" onPress={()=>setOffset(offset+20)}/>}</>}
 </AppScreen>;
}
