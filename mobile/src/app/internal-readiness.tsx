import {useCallback,useState} from "react";
import {ActivityIndicator,Text} from "react-native";
import {Action,Notice} from "@/components/auth/AuthUI";
import {AppScreen,AppCard,appScreenStyles as styles} from "@/components/layout/AppScreen";
import {WorkspaceLink} from "@/components/layout/WorkspaceLinks";
import {useReviewAction} from "@/components/scoring/ReviewUI";
import {useBackendRequest} from "@/hooks/useBackendRequest";
import {isFacilityId} from "@/services/mapService";
import {getReadiness,getSnapshots,getSnapshot,readinessAction,type Readiness,type Snapshot} from "@/services/readinessService";

export function ReadinessSummary({value}:{value:Readiness}){
 return <AppCard title={`Internal status: ${value.status}`}><Text style={styles.body}>{value.policy_version} · {value.calculated_at}</Text><Text style={styles.body}>Internal readiness does not authorize deployment, public scoring, or publication.</Text>
 {!value.blockers.length&&<Text style={styles.body}>All required internal gates pass.</Text>}{value.blockers.map((b,i)=><AppCard key={`${b.code}-${i}`} title={`${b.severity}: ${b.code}`}><Text style={styles.body}>{b.source}</Text>{isFacilityId(b.source)&&b.code!=="REVIEW_INTEGRITY_FAILED"?<WorkspaceLink href={{pathname:"/remediations/[id]",params:{id:b.source}}} label="Inspect related case"/>:<WorkspaceLink href="/scoring-reviews" label="Inspect scoring reviews and acceptance workflow"/>}</AppCard>)}
 <Text selectable style={styles.body}>Input fingerprint: {value.input_fingerprint}</Text><Text selectable style={styles.body}>Provenance: {JSON.stringify(value.provenance)}</Text></AppCard>;
}
export default function InternalReadiness(){
 const [offset,setOffset]=useState(0);const [selected,setSelected]=useState<Snapshot|null>(null);
 const load=useCallback(async(signal:AbortSignal)=>{const [preview,history]=await Promise.all([getReadiness(signal),getSnapshots(offset,signal)]);return {preview,history};},[offset]);const {result,retry}=useBackendRequest(load);const action=useReviewAction(retry,"Readiness inputs changed. Refresh the preview before saving.");
 return <AppScreen admin title="Internal readiness" description="Deterministic workflow gates and immutable historical assessments."><WorkspaceLink href="/(admin)/dashboard" label="Admin Overview"/><WorkspaceLink href="/remediation-analytics" label="Remediation analytics"/>{action.notice}<Action secondary label="Refresh readiness" onPress={retry}/>
 {result.kind==="loading"&&<ActivityIndicator/>}{result.kind==="error"&&<Notice error text={result.message}/>}{result.kind==="success"&&<><ReadinessSummary value={result.data.preview}/><Action label="Save immutable readiness snapshot" busy={action.busy} onPress={()=>void action.run(signal=>readinessAction("readiness/snapshots",{input_fingerprint:result.data.preview.input_fingerprint},signal))}/>
 <AppCard title="Snapshot history">{!result.data.history.data.length&&<Text style={styles.body}>No saved readiness snapshots.</Text>}{result.data.history.data.map(s=><Action key={s.id} secondary label={`${s.created_at} · ${s.stale?"Stale":"Current"}`} busy={action.busy} onPress={()=>void action.run(async signal=>{setSelected(await getSnapshot(s.id,signal));})}/>)}{offset>0&&<Action secondary label="Newer snapshots" onPress={()=>setOffset(offset-20)}/>}{result.data.history.data.length===20&&offset<10000&&<Action secondary label="Older snapshots" onPress={()=>setOffset(offset+20)}/>}</AppCard></>}
 {selected?.manifest&&<AppCard title={`Read-only historical snapshot · ${selected.stale?"Stale":"Current"}`}><Text style={styles.body}>{selected.id} · {selected.created_at}</Text><Text selectable style={styles.body}>Integrity SHA-256: {selected.manifest_sha256}</Text><ReadinessSummary value={selected.manifest}/><Action secondary label="Close historical snapshot" onPress={()=>setSelected(null)}/></AppCard>}
 </AppScreen>;
}
