import {useLocalSearchParams} from "expo-router";
import {useCallback} from "react";
import {Text,ActivityIndicator} from "react-native";
import {Notice} from "@/components/auth/AuthUI";
import {AppScreen,AppCard,appScreenStyles as styles} from "@/components/layout/AppScreen";
import {WorkspaceLink} from "@/components/layout/WorkspaceLinks";
import {DemonstrationSummary} from "@/components/scoring/DemonstrationUI";
import {useBackendRequest} from "@/hooks/useBackendRequest";
import {demoReport} from "@/services/integrationService";
export default function Report(){const {reportId}=useLocalSearchParams<{reportId:string}>();const load=useCallback((signal:AbortSignal)=>demoReport(reportId,signal),[reportId]);const {result}=useBackendRequest(load);return <AppScreen admin title="Historical demonstration report" description="Immutable assessment evidence. This report cannot authorize deployment or public scoring."><WorkspaceLink href="/integration-acceptance" label="Back to integration acceptance"/>{result.kind==="loading"&&<ActivityIndicator/>}{result.kind==="error"&&<Notice error text={result.message}/>}{result.kind==="success"&&<><AppCard title={result.data.stale?"Stale report — sources changed":"Read-only report"}><Text style={styles.body}>{result.data.id} · {result.data.created_at}</Text><Text selectable style={styles.body}>Manifest SHA256: {result.data.manifest_sha256}</Text></AppCard>{result.data.manifest&&<DemonstrationSummary report={result.data.manifest}/>}</>}</AppScreen>;}
