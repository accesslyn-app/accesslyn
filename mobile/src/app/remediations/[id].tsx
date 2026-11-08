import { useLocalSearchParams } from "expo-router";
import { useCallback,useState } from "react";
import { ActivityIndicator,Text,View } from "react-native";
import { ScoreBreakdown } from "@/app/accessibility-scoring/[id]";
import { Action,Field,Notice } from "@/components/auth/AuthUI";
import { AppCard,AppScreen,appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { Choice,useReviewAction } from "@/components/scoring/ReviewUI";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { isFacilityId } from "@/services/mapService";
import { evidenceTypes,priorities,remediationAction,remediationDetail,remediationEvents,type CaseDetail } from "@/services/remediationService";

export function CaseActions({data,refresh}:{data:CaseDetail;refresh:()=>void}){
 const {profile}=useAuth();const c=data.case;const latest=data.attempts[0];const action=useReviewAction(refresh, "Case version or state changed. Refresh and inspect the latest case before trying again.");
 const [owner,setOwner]=useState(c.owner_id??"");const [priority,setPriority]=useState(c.priority);const [reason,setReason]=useState("");
 const [kind,setKind]=useState<typeof evidenceTypes[number]>("test_result");const [reference,setReference]=useState("");const [description,setDescription]=useState("");
 const [selected,setSelected]=useState<string[]>([]);const [summary,setSummary]=useState("");const [decision,setDecision]=useState<"accepted"|"rejected">("rejected");const [confirm,setConfirm]=useState(false);
 const write=(endpoint:string,body:object)=>action.run(signal=>remediationAction(c.id,endpoint,{expected_version:c.version,...body},signal));
 if(["resolved","dismissed"].includes(c.status))return <Notice text="Terminal case: history and evidence are read-only. Create a new case for a new defect."/>;
 return <AppCard title="Controlled case actions">{action.notice}
  {["open","assigned"].includes(c.status)&&<>
   <Field label="Administrator owner UUID" value={owner} onChangeText={setOwner}/>{isFacilityId(owner)&&<Action secondary label="Assign case owner" busy={action.busy} onPress={()=>void write("assignment",{owner_id:owner})}/>}
   {profile&&<Action secondary label="Assign case to me" busy={action.busy} onPress={()=>void write("assignment",{owner_id:profile.id})}/>}
  </>}
  <Choice label="Case priority" value={priority} options={priorities} onChange={setPriority}/><Field label="Action or validation reason" value={reason} onChangeText={setReason} maxLength={2000} multiline/>
  {reason.trim()&&<Action secondary label="Update case priority" busy={action.busy} onPress={()=>void write("priority",{priority,reason})}/>}
  {c.owner_id===profile?.id&&["assigned","reopened"].includes(c.status)&&<Action label="Start remediation work" busy={action.busy} onPress={()=>void write("start",{})}/>}
  {c.owner_id===profile?.id&&c.status==="in_progress"&&<>
   <Choice label="Evidence type" value={kind} options={evidenceTypes} onChange={setKind}/>
   <Field label="Repository evidence reference" value={reference} onChangeText={setReference} maxLength={300} autoCapitalize="none"/>
   <Text style={styles.body}>Use test:suite-name, commit:40-character-sha, pr:17, doc:docs/file.md or manual:check-id. URLs and private-file paths are not accepted.</Text>
   <Field label="Evidence description" value={description} onChangeText={setDescription} maxLength={2000} multiline/>
   {reference.trim()&&description.trim()?<Action label="Append resolution evidence" busy={action.busy} onPress={()=>void write("evidence",{evidence_type:kind,reference,description})}/>:null}
   <Text style={styles.link}>Choose evidence for this resolution attempt</Text>{data.evidence.map(e=><Action secondary key={e.id} label={`${e.reference}${selected.includes(e.id)?" ✓":""}`} onPress={()=>setSelected(selected.includes(e.id)?selected.filter(id=>id!==e.id):[...selected,e.id])}/>)}
   <Field label="Resolution summary" value={summary} onChangeText={setSummary} maxLength={2000} multiline/>
   {selected.length>0&&summary.trim()?<Action label="Submit resolution for independent validation" busy={action.busy} onPress={()=>void write("submit-resolution",{evidence_ids:selected,resolution_summary:summary})}/>:<Notice text="Select evidence and enter a summary before submitting."/>}
  </>}
  {c.status==="ready_for_validation"&&latest&&<>
   <Text style={styles.body}>Attempt {latest.resolution_version} · {latest.resolution_summary} · Frozen evidence: {latest.evidence_ids.join(", ")}</Text>
   {profile?.id!==c.owner_id&&profile?.id!==latest.submitted_by?<>
    <Choice label="Independent decision" value={decision} options={["accepted","rejected"]} onChange={setDecision}/>
    {reason.trim()&&<Action label="Review validation decision" onPress={()=>setConfirm(true)}/>}
    {confirm&&<><Notice text={`Confirm ${decision} for resolution attempt ${latest.resolution_version}. Original reviews and scores remain unchanged.`}/><Action label="Confirm independent validation" busy={action.busy} onPress={()=>void write("validate",{resolution_version:latest.resolution_version,decision,reason})}/></>}
   </>:<Notice text="An independent administrator must validate your resolution. You cannot validate your own work."/>}
  </>}
  {["open","assigned"].includes(c.status)&&reason.trim()&&<Action secondary label="Dismiss unstarted case with reason" busy={action.busy} onPress={()=>void write("dismiss",{reason})}/>}
 </AppCard>;
}
function Timeline({id}:{id:string}){
 const [offset,setOffset]=useState(0);const load=useCallback((signal:AbortSignal)=>remediationEvents(id,offset,signal),[id,offset]);const {result,retry}=useBackendRequest(load);
 return <AppCard title="Append-only case activity"><Action secondary label="Refresh activity" onPress={retry}/>{result.kind==="error"&&<Notice error text={result.message}/>}{result.kind==="success"&&<>
  {result.data.data.map(event=><Text key={event.id} style={styles.body}>{event.created_at} · {event.event_type} · {event.previous_status??"new"} → {event.new_status} · Actor {event.actor_id} · {JSON.stringify(event.details)}</Text>)}
  {offset>0&&<Action secondary label="Newer events" onPress={()=>setOffset(offset-50)}/>}{result.data.data.length===50&&offset<10000&&<Action secondary label="Older events" onPress={()=>setOffset(offset+50)}/>}</>}
 </AppCard>;
}
function Detail({id}:{id:string}){
 const load=useCallback((signal:AbortSignal)=>remediationDetail(id,signal),[id]);const {result,retry}=useBackendRequest(load);
 return <AppScreen admin title="Remediation case" description="Follow-up validation does not certify accessibility or publish any data."><WorkspaceLink href="/remediations" label="All remediation cases"/><Action secondary label="Refresh case" onPress={retry}/>
  {result.kind==="loading"&&<ActivityIndicator accessibilityLabel="Loading remediation case"/>}{result.kind==="error"&&<Notice error text={result.message}/>}
  {result.kind==="success"&&<>
   <AppCard title={result.data.case.title}><Text style={styles.body}>{result.data.case.description}</Text><Text style={styles.body}>{result.data.case.status} · {result.data.case.priority} · {result.data.case.severity} · Version {result.data.case.version}</Text><Text style={styles.body}>Owner {result.data.case.owner_id??"Unassigned"} · Source issue {result.data.case.source_issue_code}</Text></AppCard>
   <WorkspaceLink href={{pathname:"/scoring-reviews/[id]",params:{id:result.data.case.source_batch_id}}} label="Original finalized review batch"/>
   <AppCard title="Immutable review source"><Text selectable style={styles.body}>Manifest SHA-256: {result.data.source_manifest_sha256}</Text><Text style={styles.body}>Feedback {result.data.source.feedback.id} · Revision {result.data.source.feedback.revision} · {result.data.source.feedback.comment}</Text><ScoreBreakdown result={{...result.data.source.result,explanation:result.data.source_explanation}}/></AppCard>
   <CaseActions data={result.data} refresh={retry} key={result.data.case.version}/>
   <AppCard title="Resolution evidence and attempts">{result.data.evidence.map(e=><View key={e.id}><Text style={styles.link}>{e.reference} · {e.evidence_type}</Text><Text style={styles.body}>{e.description}</Text><Text selectable style={styles.body}>Metadata SHA-256: {e.content_sha256}</Text></View>)}{result.data.attempts.map(a=><Text key={a.id} style={styles.body}>Attempt {a.resolution_version} by {a.submitted_by} · {a.resolution_summary} · Evidence {a.evidence_ids.join(", ")}</Text>)}</AppCard>
   <AppCard title="Independent validation history">{result.data.validations.map(v=><Text key={v.id} style={styles.body}>Attempt {v.resolution_version}: {v.decision} · {v.reason} · Validator {v.reviewer_id}</Text>)}</AppCard>
   <Timeline id={id} key={`${id}-${result.data.case.version}`}/>
  </>}
 </AppScreen>;
}
export default function RemediationDetail(){const {id}=useLocalSearchParams<{id:string}>();return isFacilityId(id)?<Detail id={id} key={id}/>:<AppScreen admin title="Invalid remediation link" description="Choose a case from the tracker."/>;}
