import {useLocalSearchParams} from "expo-router";
import {randomUUID} from "expo-crypto";
import {useCallback,useEffect,useState} from "react";
import {ActivityIndicator,Text,View} from "react-native";
import {Action,Field,Notice} from "@/components/auth/AuthUI";
import {AppScreen,AppCard,appScreenStyles as styles} from "@/components/layout/AppScreen";
import {WorkspaceLink} from "@/components/layout/WorkspaceLinks";
import {Choice,useReviewAction} from "@/components/scoring/ReviewUI";
import {useBackendRequest} from "@/hooks/useBackendRequest";
import {directoryCategories,directoryStatuses,directoryDetail,directoryPage,saveDirectory,type ManagedFacility,type DirectoryInput} from "@/services/facilityManagementService";

export function FacilityEditor({facility,onSaved,onCancel}:{facility:ManagedFacility|null;onSaved:()=>void;onCancel:()=>void}){
 const [name,setName]=useState(facility?.name??"");const [description,setDescription]=useState(facility?.description??"");const [address,setAddress]=useState(facility?.address??"");
 const [lat,setLat]=useState(facility?String(facility.latitude):"");const [lon,setLon]=useState(facility?String(facility.longitude):"");
 const [category,setCategory]=useState<DirectoryInput["category"]>(facility?.category??"medical_center");const [status,setStatus]=useState<DirectoryInput["status"]>(facility?.status??"pending");
 const [reason,setReason]=useState("");const [confirmed,setConfirmed]=useState(false);const [reviewing,setReviewing]=useState(false);const [requestId]=useState(()=>randomUUID());
 const action=useReviewAction(onSaved,"Facility changed. Close this form and reopen the latest record before saving; your unsaved values remain here for comparison.");
 const publicChange=status==="verified"||facility?.status==="verified";
 const valid=!!name.trim()&&!!address.trim()&&!!reason.trim()&&!!lat.trim()&&!!lon.trim()&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lon))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lon))<=180;
 const input:DirectoryInput={name:name.trim(),description:description.trim(),address:address.trim(),latitude:Number(lat),longitude:Number(lon),category,status,reason:reason.trim(),confirmed_public_change:confirmed};
 return <AppCard title={facility?`Edit ${facility.name}`:"Add a facility"}>{action.notice}
 {reviewing?<><Text style={styles.body}>Review directory change</Text><Text style={styles.body}>{input.name} · {category} · {address}</Text><Text style={styles.body}>Latitude {lat} · Longitude {lon}</Text><Text style={styles.body}>{description||"No description"}</Text><Text style={styles.body}>Visibility: {status==="verified"?"Visible in directory and map":status==="pending"?"Hidden draft":"Hidden / rejected"}</Text><Text style={styles.body}>Reason: {reason}</Text>
 {publicChange&&<><Notice text="This changes the public directory or map. It does not verify accessibility features or publish scores."/><Action secondary label={confirmed?"Public directory change confirmed ✓":"Confirm public directory change"} onPress={()=>setConfirmed(!confirmed)}/></>}
 {(!publicChange||confirmed)&&<Action label="Save facility" busy={action.busy} onPress={()=>void action.run(signal=>saveDirectory(input,signal,facility?.id,facility?.management_version,requestId))}/>}
 <Action secondary label="Back to editing" busy={action.busy} onPress={()=>{setReviewing(false);setConfirmed(false);}}/>
 </>:<><Field label="Facility name" value={name} onChangeText={setName} maxLength={200}/><Choice label="Facility category" value={category} options={directoryCategories} onChange={setCategory}/><Field label="Street address" value={address} onChangeText={setAddress} maxLength={500}/><Field label="Description" value={description} onChangeText={setDescription} maxLength={2000} multiline/>
 <View style={styles.row}><View style={{flexGrow:1,flexBasis:200}}><Field label="Latitude" value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation"/></View><View style={{flexGrow:1,flexBasis:200}}><Field label="Longitude" value={lon} onChangeText={setLon} keyboardType="numbers-and-punctuation"/></View></View>
 <Text style={styles.body}>Use decimal coordinates from a reliable map. Latitude is north/south; longitude is east/west. For Yerevan, values are near 40.18, 44.51. Check the exact facility location before making it visible.</Text>
 <Choice label="Directory status" value={status} options={directoryStatuses} onChange={setStatus}/><Text style={styles.body}>pending = hidden draft · verified = visible directory location · rejected = hidden. Directory verification makes no accessibility claim.</Text>
 <Field label="Change reason and location source" value={reason} onChangeText={setReason} maxLength={1000} multiline/>
 {valid?<Action label="Review facility changes" onPress={()=>setReviewing(true)}/>:<Notice text="Complete name, address, valid decimal coordinates and change reason to review."/>}</>}
 <Action secondary label="Close editor" busy={action.busy} onPress={onCancel}/></AppCard>;
}
export default function ManageFacilities(){
 const params=useLocalSearchParams<{edit?:string}>();const [deepLinkError,setDeepLinkError]=useState("");
 const [status,setStatus]=useState("all");const [category,setCategory]=useState("all");const [offset,setOffset]=useState(0);const [editor,setEditor]=useState<ManagedFacility|null|undefined>(undefined);const [generation,setGeneration]=useState(0);
 const load=useCallback((signal:AbortSignal)=>directoryPage(status,category,offset,signal),[status,category,offset]);const {result,retry}=useBackendRequest(load);const action=useReviewAction(retry);
 useEffect(()=>{if(!params.edit)return;const controller=new AbortController();void directoryDetail(params.edit,controller.signal).then(f=>{if(!controller.signal.aborted){setDeepLinkError("");setEditor(f);setGeneration(g=>g+1);}}).catch(()=>{if(!controller.signal.aborted)setDeepLinkError("Could not load the requested facility. Refresh the directory and select it below.");});return()=>controller.abort();},[params.edit]);
 function finish(){setEditor(undefined);retry();}
 return <AppScreen admin title="Manage Facilities" description="Create and maintain facility locations. Directory visibility is separate from accessibility verification.">
 <WorkspaceLink href="/facility-quality" label="Review facility quality"/>{deepLinkError&&<Notice error text={deepLinkError}/>}<Action label="Add a facility" busy={action.busy} onPress={()=>{setEditor(null);setGeneration(g=>g+1);}}/>{action.notice}
 {editor!==undefined&&<FacilityEditor key={generation} facility={editor} onSaved={finish} onCancel={()=>setEditor(undefined)}/>}
 <AppCard title="Directory"><Choice label="Visibility filter" value={status} options={["all",...directoryStatuses]} onChange={v=>{setOffset(0);setStatus(v);}}/><Choice label="Category filter" value={category} options={["all",...directoryCategories]} onChange={v=>{setOffset(0);setCategory(v);}}/><Action secondary label="Refresh facilities" onPress={retry}/></AppCard>
 {result.kind==="loading"&&<ActivityIndicator accessibilityLabel="Loading directory"/>}{result.kind==="error"&&<Notice error text={result.message}/>}
 {result.kind==="success"&&<>{!result.data.data.length&&<Notice text="No facilities match this page. Add a facility or change filters."/>}{result.data.data.map(f=><AppCard key={f.id} title={f.name}><Text style={styles.body}>{f.category} · {f.status==="verified"?"Visible":f.status==="pending"?"Hidden draft":"Hidden / rejected"}</Text><Text style={styles.body}>{f.address} · {f.latitude}, {f.longitude}</Text><Text style={styles.body}>Record version {f.management_version}</Text><Action secondary label={`Edit ${f.name}`} busy={action.busy} onPress={()=>void action.run(async signal=>{const latest=await directoryDetail(f.id,signal);setEditor(latest);setGeneration(g=>g+1);})}/>{f.status==="verified"&&<WorkspaceLink href={{pathname:"/facilities/[id]",params:{id:f.id}}} label="View public facility page"/>}</AppCard>)}
 {offset>0&&<Action secondary label="Previous facilities" onPress={()=>setOffset(offset-20)}/>}{result.data.data.length===20&&offset<10000&&<Action secondary label="Next facilities" onPress={()=>setOffset(offset+20)}/>}</>}
 </AppScreen>;
}
