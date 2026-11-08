import {beforeEach,expect,jest,test} from "@jest/globals";
import {fireEvent,render} from "@testing-library/react-native";
import Remediations,{RemediationMetrics} from "@/app/remediations";
import {CaseActions} from "@/app/remediations/[id]";
import {ApiError} from "@/services/apiClient";
import {remediationAction,remediationPage,type CaseDetail,type Metrics} from "@/services/remediationService";
const id="94cc7100-65f3-5635-923d-07fdde6923f1";
const other="94cc7100-65f3-5635-923d-07fdde6923f2";
const metrics:Metrics={total:0,dismissed:0,status_counts:{},priority_counts:{},resolution:{numerator:0,denominator:0,percent:null},reopen:{numerator:0,denominator:0,percent:null},validation_acceptance:{numerator:0,denominator:0,percent:null}};
const data:CaseDetail={case:{id,title:"Synthetic issue",description:"Fix context",status:"in_progress",priority:"p2",severity:"medium",owner_id:id,created_by:other,version:4,source_batch_id:other,source_review_item_id:other,source_feedback_id:other,source_evidence_id:other,source_issue_code:"STALE_SNAPSHOT",created_at:"2026-11-08",updated_at:"2026-11-08"},evidence:[],attempts:[],validations:[],source:{result:{} as CaseDetail["source"]["result"],feedback:{id:other,revision:1,comment:"Synthetic",issue_codes:["STALE_SNAPSHOT"]}},source_manifest_sha256:"a".repeat(64),source_explanation:{} as CaseDetail["source_explanation"]};
jest.mock("expo-router",()=>({useLocalSearchParams:()=>({feedback:"94cc7100-65f3-5635-923d-07fdde6923f2",issue:"STALE_SNAPSHOT"})}));
jest.mock("@/contexts/AuthContext",()=>({useAuth:()=>({profile:{id:"94cc7100-65f3-5635-923d-07fdde6923f1"},session:{access_token:"remediation-test"}})}));
jest.mock("@/lib/supabase",()=>({getSupabase:jest.fn()}));
jest.mock("@/components/layout/WorkspaceLinks",()=>({WorkspaceLink:()=>null}));
jest.mock("@/services/remediationService",()=>({...jest.requireActual<object>("@/services/remediationService"),remediationPage:jest.fn(),remediationAction:jest.fn()}));
beforeEach(()=>{jest.clearAllMocks();jest.mocked(remediationPage).mockResolvedValue({cases:[],metrics});jest.mocked(remediationAction).mockResolvedValue({case_id:id,version:5,status:"in_progress"});});

test("empty metrics are unavailable rather than zero percent",async()=>{const app=await render(<RemediationMetrics metrics={metrics}/>);expect(app.getByText("Resolution: Unavailable (0/0)")).toBeTruthy();});
test("creates a case from selected frozen feedback",async()=>{
 const app=await render(<Remediations/>);expect(await app.findByText("No remediation cases on this page.")).toBeTruthy();
 await fireEvent.changeText(app.getByLabelText("Case title"),"Synthetic issue");await fireEvent.changeText(app.getByLabelText("Problem and expected behavior"),"Review context");
 await fireEvent.press(app.getByRole("button",{name:"Create remediation case"}));expect(await app.findByText("Review action saved.")).toBeTruthy();
 expect(remediationAction).toHaveBeenCalledWith(undefined,"",expect.objectContaining({source_feedback_id:other,source_issue_code:"STALE_SNAPSHOT"}),expect.anything());
});
test("resolution requires explicit evidence selection and summary",async()=>{
 const evidence={id:other,submitted_by:id,evidence_type:"test_result" as const,reference:"test:scoring",description:"Observed",content_sha256:"a".repeat(64),created_at:"2026-11-08"};
 const app=await render(<CaseActions data={{...data,evidence:[evidence]}} refresh={jest.fn()}/>);
 expect(app.queryByRole("button",{name:"Submit resolution for independent validation"})).toBeNull();
 await fireEvent.press(app.getByRole("button",{name:"test:scoring"}));await fireEvent.changeText(app.getByLabelText("Resolution summary"),"Synthetic resolution");
 await fireEvent.press(app.getByRole("button",{name:"Submit resolution for independent validation"}));
 expect(await app.findByText("Review action saved.")).toBeTruthy();expect(remediationAction).toHaveBeenCalledWith(id,"submit-resolution",expect.objectContaining({expected_version:4,evidence_ids:[other]}),expect.anything());
});
test("owner cannot see self-validation controls",async()=>{
 const app=await render(<CaseActions data={{...data,case:{...data.case,status:"ready_for_validation"},attempts:[{id:other,resolution_version:1,submitted_by:id,evidence_ids:[other],resolution_summary:"Done",created_at:"2026-11-08"}]}} refresh={jest.fn()}/>);
 expect(app.getByText("An independent administrator must validate your resolution. You cannot validate your own work.")).toBeTruthy();expect(app.queryByRole("button",{name:"Review validation decision"})).toBeNull();
});
test("independent decision uses the exact attempt and version",async()=>{
 const app=await render(<CaseActions data={{...data,case:{...data.case,owner_id:other,status:"ready_for_validation"},attempts:[{id:other,resolution_version:2,submitted_by:other,evidence_ids:[other],resolution_summary:"Retested",created_at:"2026-11-08"}]}} refresh={jest.fn()}/>);
 await fireEvent.changeText(app.getByLabelText("Action or validation reason"),"Independent synthetic test");await fireEvent.press(app.getByRole("button",{name:"Review validation decision"}));expect(remediationAction).not.toHaveBeenCalled();
 await fireEvent.press(app.getByRole("button",{name:"Confirm independent validation"}));expect(await app.findByText("Review action saved.")).toBeTruthy();expect(remediationAction).toHaveBeenCalledWith(id,"validate",expect.objectContaining({expected_version:4,resolution_version:2,decision:"rejected"}),expect.anything());
});
test("terminal case has no mutation form",async()=>{
 const app=await render(<CaseActions data={{...data,case:{...data.case,status:"resolved"}}} refresh={jest.fn()}/>);expect(app.getByText("Terminal case: history and evidence are read-only. Create a new case for a new defect.")).toBeTruthy();expect(app.queryByLabelText("Action or validation reason")).toBeNull();
});
test("stale assignment does not overwrite newer work",async()=>{
 jest.mocked(remediationAction).mockRejectedValue(new ApiError("conflict","version changed"));const app=await render(<CaseActions data={{...data,case:{...data.case,status:"assigned"}}} refresh={jest.fn()}/>);
 await fireEvent.press(app.getByRole("button",{name:"Assign case to me"}));expect(await app.findByText("Case version or state changed. Refresh and inspect the latest case before trying again.")).toBeTruthy();
});
