import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { ScoreBreakdown } from "@/app/accessibility-scoring/[id]";
import { Action, Field, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { Choice, useReviewAction } from "@/components/scoring/ReviewUI";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { isFacilityId } from "@/services/mapService";
import { issueCodes, reviewItem, submitFeedback, type FeedbackInput } from "@/services/scoringReviewService";

export function FeedbackForm({id, revision, refresh}: {id:string;revision:number;refresh:()=>void}) {
  const [input,setInput]=useState<FeedbackInput>({correctness:"uncertain",explanation_quality:"needs_improvement",coverage_assessment:"uncertain",issue_codes:[],comment:"",expected_revision:revision});
  const action=useReviewAction(refresh);
  const commentRequired=input.correctness === "incorrect" || input.issue_codes.includes("OTHER");
  return <AppCard title={`Submit feedback revision ${revision+1}`}>
    {action.notice}
    <Choice label="Calculation" value={input.correctness} options={["correct","incorrect","uncertain"]} onChange={correctness=>setInput({...input,correctness})}/>
    <Choice label="Explanation" value={input.explanation_quality} options={["clear","needs_improvement","unclear"]} onChange={explanation_quality=>setInput({...input,explanation_quality})}/>
    <Choice label="Coverage" value={input.coverage_assessment} options={["appropriate","inappropriate","uncertain"]} onChange={coverage_assessment=>setInput({...input,coverage_assessment})}/>
    <Text style={styles.link}>Issue codes (optional)</Text><ResponsiveGrid>{issueCodes.map(code=><Action secondary key={code} label={`${code}${input.issue_codes.includes(code)?" ✓":""}`} onPress={()=>setInput({...input,issue_codes:input.issue_codes.includes(code)?input.issue_codes.filter(c=>c!==code):[...input.issue_codes,code]})}/>)}</ResponsiveGrid>
    <Field label="Review comment" value={input.comment} onChangeText={comment=>setInput({...input,comment})} maxLength={2000} multiline/>
    {commentRequired && !input.comment.trim() ? <Notice text="Add a comment for an incorrect judgment or OTHER issue."/> : <Action label="Submit review feedback" busy={action.busy} onPress={()=>void action.run(signal=>submitFeedback(id,input,signal))}/>}
    <Text style={styles.body}>Use reviewed evidence only. Do not include private photos, credentials or personal medical information.</Text>
  </AppCard>;
}
function ItemPage({id}:{id:string}) {
  const {profile}=useAuth(); const load=useCallback((signal:AbortSignal)=>reviewItem(id,signal),[id]);const {result,retry}=useBackendRequest(load);
  return <AppScreen admin title="Review scoring quality" description="Judgments are internal validation feedback and cannot change scores.">
    <WorkspaceLink href="/scoring-reviews" label="Review dashboard"/><Action secondary label="Refresh review item" onPress={retry}/>
    {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading review item"/>}
    {result.kind === "error" && <Notice error text={result.message}/>}
    {result.kind === "success" && <>
      <WorkspaceLink href={{pathname:"/scoring-reviews/[id]",params:{id:result.data.batch.id}}} label="Back to batch"/>
      <Text style={styles.body}>Facility {result.data.score.result.facility_id} · Snapshot saved {result.data.score.calculated_at} · {result.data.item.source_kind}</Text>
      {result.data.score.stale && <Notice text="Stale snapshot: review the original historical inputs, not the current facility state."/>}
      <ScoreBreakdown result={{...result.data.score.result,explanation:result.data.score.explanation}}/>
      {result.data.batch.status === "in_review" && result.data.item.assigned_reviewer_id === profile?.id && <FeedbackForm id={id} revision={result.data.feedback[0]?.revision??0} refresh={retry} key={result.data.feedback[0]?.revision??0}/>}
      {result.data.batch.status === "finalized" && result.data.feedback[0]?.issue_codes.map(code =>
        <WorkspaceLink key={code} href={{pathname:"/remediations",params:{feedback:result.data.feedback[0].id,issue:code}}} label={`Track remediation: ${code}`} />)}
      <AppCard title="Append-only review history">
        {!result.data.feedback.length && <Text style={styles.body}>No feedback yet.</Text>}
        {result.data.feedback.map(f=><View key={f.id}><Text style={styles.link}>Revision {f.revision} · {f.created_at}</Text><Text style={styles.body}>{f.correctness} · {f.explanation_quality} · {f.coverage_assessment}</Text><Text style={styles.body}>{f.issue_codes.join(", ")} · {f.comment}</Text></View>)}
      </AppCard>
    </>}
  </AppScreen>;
}
export default function ReviewItemPage(){const {id}=useLocalSearchParams<{id:string}>();return isFacilityId(id)?<ItemPage id={id} key={id}/>:<AppScreen admin title="Invalid item link" description="Choose an assigned review item."/>;}
