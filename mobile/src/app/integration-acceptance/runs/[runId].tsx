import {useLocalSearchParams} from "expo-router";
import {useCallback} from "react";
import {Text,ActivityIndicator} from "react-native";
import {Action,Notice} from "@/components/auth/AuthUI";
import {AppScreen,AppCard,appScreenStyles as styles} from "@/components/layout/AppScreen";
import {WorkspaceLink} from "@/components/layout/WorkspaceLinks";
import {useBackendRequest} from "@/hooks/useBackendRequest";
import {acceptanceRun} from "@/services/integrationService";
export default function Run(){const {runId}=useLocalSearchParams<{runId:string}>();const load=useCallback((signal:AbortSignal)=>acceptanceRun(runId,signal),[runId]);const {result,retry}=useBackendRequest(load);return <AppScreen admin title="Acceptance run evidence" description="Read-only recorded synthetic results. Blocked is not passed."><WorkspaceLink href="/integration-acceptance" label="Back to integration acceptance"/><Action secondary label="Refresh run" onPress={retry}/>{result.kind==="loading"&&<ActivityIndicator/>}{result.kind==="error"&&<Notice error text={result.message}/>}{result.kind==="success"&&<><AppCard title={`Run status: ${result.data.status}`}><Text style={styles.body}>{result.data.scenario_version} · {result.data.started_at}</Text><Text selectable style={styles.body}>Baseline {result.data.baseline_commit} · Fixture SHA256 {result.data.fixture_fingerprint}</Text></AppCard>{result.data.results?.map(r=><AppCard key={r.scenario_id} title={`${r.scenario_id} · ${r.status}`}><Text style={styles.body}>Expected: {r.expected}</Text><Text style={styles.body}>Actual: {r.actual}</Text><Text style={styles.body}>{r.reason_codes.join(" · ")}</Text></AppCard>)}</>}</AppScreen>;}
