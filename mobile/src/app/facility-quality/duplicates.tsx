import {useCallback,useState} from "react";
import {ActivityIndicator} from "react-native";
import {Action,Notice} from "@/components/auth/AuthUI";
import {AppScreen} from "@/components/layout/AppScreen";
import {WorkspaceLink} from "@/components/layout/WorkspaceLinks";
import {QualityCard} from "@/components/scoring/FacilityQualityUI";
import {useBackendRequest} from "@/hooks/useBackendRequest";
import {qualityDuplicates} from "@/services/facilityQualityService";
export default function Duplicates(){const [offset,setOffset]=useState(0);const load=useCallback((signal:AbortSignal)=>qualityDuplicates(offset,signal),[offset]);const {result,retry}=useBackendRequest(load);return <AppScreen admin title="Duplicate candidates" description="Proximity and similar identity are signals for review. Shared campuses and departments can be legitimate separate records."><WorkspaceLink href="/facility-quality" label="Back to facility quality"/><Action secondary label="Refresh candidates" onPress={retry}/>{result.kind==="loading"&&<ActivityIndicator/>}{result.kind==="error"&&<Notice error text={result.message}/>}{result.kind==="success"&&<>{!result.data.data.length&&<Notice text="No recorded duplicate candidates on this page."/>}{result.data.data.map(f=><QualityCard key={f.id} finding={f}/>)}{offset>0&&<Action secondary label="Previous candidates" onPress={()=>setOffset(offset-20)}/>}{result.data.data.length===20&&offset<10000&&<Action secondary label="Next candidates" onPress={()=>setOffset(offset+20)}/>}</>}</AppScreen>;}
