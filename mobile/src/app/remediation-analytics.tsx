import {useCallback,useState} from "react";
import {ActivityIndicator,Text} from "react-native";
import {Action,Field,Notice} from "@/components/auth/AuthUI";
import {AppScreen,AppCard,appScreenStyles as styles} from "@/components/layout/AppScreen";
import {WorkspaceLink} from "@/components/layout/WorkspaceLinks";
import {Choice,useReviewAction} from "@/components/scoring/ReviewUI";
import {useBackendRequest} from "@/hooks/useBackendRequest";
import {isFacilityId} from "@/services/mapService";
import {priorities,statuses} from "@/services/remediationService";
import {getAnalytics,getQueue,readinessAction,type AgedCase} from "@/services/readinessService";

export function EscalationCard({item,refresh}:{item:AgedCase;refresh:()=>void}){
 const [reason,setReason]=useState("");const [confirmed,setConfirmed]=useState(false);const action=useReviewAction(refresh);
 return <AppCard title={`${item.priority.toUpperCase()} · ${item.level.toUpperCase()} · ${item.title}`}>
 <Text style={styles.body}>{item.status} · Age {item.age_hours.toFixed(1)} hours · In current state {item.state_age_hours.toFixed(1)} hours · {item.age_bucket} · Reopened {item.reopen_count} times</Text>
 <Text style={styles.body}>Owner: {item.owner_id??"Unassigned"}</Text><WorkspaceLink href={{pathname:"/remediations/[id]",params:{id:item.id}}} label="View source case"/>
 {action.notice}{item.escalations.map(e=><Text style={styles.body} key={e.id}>{e.level}: {e.acknowledged?"Acknowledged":"Unacknowledged"} · {e.detected_at}</Text>)}
 {item.escalations.some(e=>!e.acknowledged)&&<><Field label="Acknowledgment reason" value={reason} onChangeText={setReason} maxLength={1000}/><Action secondary label={confirmed?"Acknowledgment confirmed ✓":"Confirm: acknowledge only; leave case unchanged"} onPress={()=>setConfirmed(!confirmed)}/>
 {confirmed&&reason.trim()&&item.escalations.filter(e=>!e.acknowledged).map(e=><Action key={e.id} label={`Acknowledge ${e.level}`} busy={action.busy} onPress={()=>void action.run(signal=>readinessAction(`remediations/escalations/${e.id}/acknowledge`,{confirmed:true,reason},signal))}/>)}</>}
 </AppCard>;
}
export default function RemediationAnalytics(){
 const [priority,setPriority]=useState("all");const [status,setStatus]=useState("all");const [owner,setOwner]=useState("");const [age,setAge]=useState("0");const [offset,setOffset]=useState(0);const [query,setQuery]=useState("limit=20");
 const load=useCallback(async(signal:AbortSignal)=>{const [metrics,queue]=await Promise.all([getAnalytics(signal),getQueue(new URLSearchParams(`${query}&offset=${offset}`),signal)]);return {metrics,queue};},[query,offset]);
 const {result,retry}=useBackendRequest(load);const action=useReviewAction(retry);
 const valid=(!owner||isFacilityId(owner))&&Number.isFinite(Number(age))&&Number(age)>=0&&Number(age)<=1000000;
 return <AppScreen admin title="Remediation analytics" description="Internal aging and advisory escalation. No automatic case or publication decisions.">
 <WorkspaceLink href="/(admin)/dashboard" label="Admin Overview"/><WorkspaceLink href="/internal-readiness" label="Internal readiness"/>{action.notice}
 <AppCard title="Queue filters"><Choice label="Priority" value={priority} options={["all",...priorities]} onChange={setPriority}/><Choice label="Status" value={status} options={["all",...statuses]} onChange={setStatus}/><Field label="Owner UUID" value={owner} onChangeText={setOwner}/><Field label="Minimum age in hours" value={age} onChangeText={setAge}/>
 {valid?<Action label="Apply analytics filters" onPress={()=>{const q=new URLSearchParams({limit:"20",min_age_hours:age});if(priority!=="all")q.set("priority",priority);if(status!=="all")q.set("status",status);if(owner)q.set("owner_id",owner);setOffset(0);setQuery(q.toString());}}/>:<Notice error text="Use a valid owner UUID and age between 0 and 1000000 hours."/>}</AppCard>
 <Action secondary label="Refresh analytics" onPress={retry}/><Action label="Record current threshold crossings" busy={action.busy} onPress={()=>void action.run(signal=>readinessAction("remediations/escalations/evaluate",{},signal))}/>
 <Text style={styles.body}>Recording crossings creates deduplicated advisory events. Acknowledgment does not resolve a case or pause aging.</Text>
 {result.kind==="loading"&&<ActivityIndicator/>}{result.kind==="error"&&<Notice error text={result.message}/>}
 {result.kind==="success"&&<><AppCard title="All-time workflow metrics"><Text style={styles.body}>{result.data.metrics.policy_version} · {result.data.metrics.calculated_at} · Total {result.data.metrics.total}</Text>
 {(["overdue","resolution","reopen"] as const).map(key=>{const r=result.data.metrics[key];return <Text key={key} style={styles.body}>{key}: {r.percent===null?"Unavailable":`${r.percent}%`} ({r.numerator}/{r.denominator})</Text>;})}
 <Text style={styles.body}>Mean resolution: {result.data.metrics.mean_resolution_hours?.toFixed(1)??"Unavailable"} hours ({result.data.metrics.resolved_duration_count} resolved cases with history; {result.data.metrics.missing_resolution_history} missing)</Text>
 {(["by_age","by_status","by_priority","by_owner"] as const).map(key=><Text key={key} style={styles.body}>{key}: {Object.entries(result.data.metrics[key]).map(([k,v])=>`${k}: ${v}`).join(" · ")||"No cases"}</Text>)}</AppCard>
 <Text style={styles.body}>Filtered cases: {result.data.queue.total}</Text>{!result.data.queue.data.length&&<Text style={styles.body}>No cases match these filters.</Text>}{result.data.queue.data.map(c=><EscalationCard key={c.id} item={c} refresh={retry}/>)}
 {offset>0&&<Action secondary label="Previous page" onPress={()=>setOffset(offset-20)}/>}{offset+20<result.data.queue.total&&offset<10000&&<Action secondary label="Next page" onPress={()=>setOffset(offset+20)}/>}</>}
 </AppScreen>;
}
