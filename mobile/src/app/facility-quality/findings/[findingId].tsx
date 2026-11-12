import {reconciliationAction,type ReconciliationCase} from "@/services/facilityReconciliationService";
import {randomUUID} from "expo-crypto";
import {router,useLocalSearchParams} from "expo-router";
import {useCallback,useState} from "react";
import {ActivityIndicator,Text} from "react-native";
import {Action,Field,Notice} from "@/components/auth/AuthUI";
import {AppScreen,AppCard,appScreenStyles as styles} from "@/components/layout/AppScreen";
import {WorkspaceLink} from "@/components/layout/WorkspaceLinks";
import {QualityCard} from "@/components/scoring/FacilityQualityUI";
import {useReviewAction} from "@/components/scoring/ReviewUI";
import {useBackendRequest} from "@/hooks/useBackendRequest";
import {previewQuality,qualityAction,qualityDetail,type QualityFinding,type QualityPreview} from "@/services/facilityQualityService";
export function QualityDecisions({finding:f,refresh}:{finding:QualityFinding;refresh:()=>void}) {
 const [reason,setReason]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const [preview,setPreview]=useState<QualityPreview|null>(null);
 const [request,setRequest]=useState("");
 const action=useReviewAction(refresh,"Finding or directory changed. Refresh and inspect before deciding.");
 const editable=f.status!=="superseded";
 return <AppCard title="Review decision">
  {action.notice}
  {editable&&!f.stale&&["open","acknowledged"].includes(f.status)&&<Action secondary label="Open reconciliation case" busy={action.busy} onPress={()=>void action.run(async signal=>{
    const item=await reconciliationAction<ReconciliationCase>("cases",{finding_id:f.id,expected_version:f.version,priority:f.severity==="high"?"P1":f.severity==="medium"?"P2":"P3"},signal);
    router.push({pathname:"/facility-reconciliation/cases/[caseId]",params:{caseId:item.id}});
  })}/>}
  <WorkspaceLink href={{pathname:"/manage-facilities",params:{edit:f.facility_id}}} label="Correct facility through directory editor"/>
  {f.candidate_facility_id&&<WorkspaceLink href={{pathname:"/manage-facilities",params:{edit:f.candidate_facility_id}}} label="Correct candidate through directory editor"/>}
  <Text style={styles.body}>Opening the editor does not resolve this finding. Re-evaluate after corrections. No merge or report transfer is available.</Text>
  {!editable&&<Notice text="Superseded finding: inspect its re-evaluation history and replacement run."/>}
  {editable&&f.stale&&<Notice text="The facility changed. Re-evaluate before acknowledging or dismissing this finding."/>}
  {editable&&<Field label="Quality review reason" value={reason} onChangeText={setReason} maxLength={1000} multiline/>}
  {editable&&!!reason.trim()&&<>
   {f.status==="open"&&!f.stale&&<Action secondary label="Acknowledge finding" busy={action.busy} onPress={()=>void action.run(signal=>qualityAction(`findings/${f.id}/acknowledge`,{expected_version:f.version,reason},signal))}/>}
   <Action secondary label="Preview re-evaluation" busy={action.busy} onPress={()=>void action.run(async signal=>{setPreview(await previewQuality(signal));setRequest(randomUUID());},"Preview ready. No changes saved.")}/>
   {preview&&<>
    <Text style={styles.body}>Current directory: {preview.evaluated_count} records, {preview.finding_count} findings</Text>
    <Action label="Confirm re-evaluation" busy={action.busy} onPress={()=>void action.run(async signal=>{await qualityAction(`findings/${f.id}/reevaluate`,{expected_version:f.version,reason,confirmed:true,input_fingerprint:preview.input_fingerprint,request_id:request},signal);setPreview(null);})}/>
   </>}
   {!f.stale&&["open","acknowledged"].includes(f.status)&&<>
    <Action secondary label={confirmed?"Dismissal confirmed ✓":"Confirm dismissal as reviewed false positive"} onPress={()=>setConfirmed(!confirmed)}/>
    {confirmed&&<Action label="Dismiss finding with reason" busy={action.busy} onPress={()=>void action.run(signal=>qualityAction(`findings/${f.id}/dismiss`,{expected_version:f.version,reason,confirmed:true},signal))}/>}
   </>}
  </>}
 </AppCard>;
}
export default function Finding(){const {findingId}=useLocalSearchParams<{findingId:string}>();const [offset,setOffset]=useState(0);const load=useCallback((signal:AbortSignal)=>qualityDetail(findingId,offset,signal),[findingId,offset]);const {result,retry}=useBackendRequest(load);return <AppScreen admin title="Facility quality review" description="Historical quality evidence and controlled administrator decisions."><WorkspaceLink href="/facility-quality" label="Back to quality queue"/><Action secondary label="Refresh finding" onPress={retry}/>{result.kind==="loading"&&<ActivityIndicator/>}{result.kind==="error"&&<Notice error text={result.message}/>}{result.kind==="success"&&<><QualityCard finding={result.data.finding}/><QualityDecisions key={`${result.data.finding.id}-${result.data.finding.version}`} finding={result.data.finding} refresh={retry}/><AppCard title="Append-only review history">{!result.data.events.length&&<Text style={styles.body}>No review decisions yet.</Text>}{result.data.events.map(e=><Text key={e.id} style={styles.body}>{e.created_at} · {e.event_type} · {e.reason} · {JSON.stringify(e.metadata)}</Text>)}{offset>0&&<Action secondary label="Newer quality events" onPress={()=>setOffset(offset-20)}/>}{result.data.events.length===20&&offset<10000&&<Action secondary label="Older quality events" onPress={()=>setOffset(offset+20)}/>}</AppCard></>}</AppScreen>;}
