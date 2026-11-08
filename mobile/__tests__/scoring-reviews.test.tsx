import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import Reviews from "@/app/scoring-reviews";
import BatchPage from "@/app/scoring-reviews/[id]";
import { FeedbackForm } from "@/app/scoring-reviews/items/[id]";
import { ApiError } from "@/services/apiClient";
import { batchTransition, createReview, reviewBatch, reviewBatches, reviewEvidence, submitFeedback, type ReviewBatch, type ReviewSummary } from "@/services/scoringReviewService";

const id="94cc7100-65f3-5635-923d-07fdde6923f1";
const summary:ReviewSummary={total:1,assigned:1,reviewed:1,correct:1,incorrect:0,uncertain:0,explanation_issues:0,coverage_issues:0,coverage_uncertain:0,blocking:0,completion_rate:100,correctness_agreement:100,explanation_issue_rate:0,coverage_issue_rate:0,can_finalize:true};
const batch:ReviewBatch={id,title:"Synthetic review",status:"in_review",created_by:id,created_at:"2026-11-08T00:00:00Z",protocol_version:"review-1.0.0",scoring_model_version:"demo-1.0.0",selection_seed:"seed",selection_manifest:{strata:{UNKNOWN:"selected",BOTH_PASS:"unavailable"},selected_count:1,limitations:[]}};
jest.mock("expo-router",()=>({useLocalSearchParams:()=>({id:"94cc7100-65f3-5635-923d-07fdde6923f1"})}));
jest.mock("@/contexts/AuthContext",()=>({useAuth:()=>({profile:{id:"94cc7100-65f3-5635-923d-07fdde6923f1"},session:{access_token:"review-test"}})}));
jest.mock("@/lib/supabase",()=>({getSupabase:jest.fn()}));
jest.mock("@/components/layout/WorkspaceLinks",()=>({WorkspaceLink:()=>null}));
jest.mock("@/services/scoringReviewService",()=>({...jest.requireActual<object>("@/services/scoringReviewService"),reviewBatches:jest.fn(),createReview:jest.fn(),reviewBatch:jest.fn(),batchTransition:jest.fn(),reviewEvidence:jest.fn(),submitFeedback:jest.fn()}));
beforeEach(()=>{jest.clearAllMocks();jest.mocked(reviewBatches).mockResolvedValue([]);jest.mocked(reviewBatch).mockResolvedValue({batch,items:[],summary});});

test("creates a reproducible review batch from dashboard",async()=>{
  jest.mocked(createReview).mockResolvedValue({batch_id:id});
  const app=await render(<Reviews/>);
  expect(await app.findByText("No review batches on this page.")).toBeTruthy();
  await fireEvent.changeText(app.getByLabelText("Batch title"),"Synthetic batch");
  await fireEvent.changeText(app.getByLabelText("Selection seed"),"seed-20");
  await fireEvent.press(app.getByRole("button",{name:"Create batch"}));
  expect(await app.findByText("Review action saved.")).toBeTruthy();
  expect(createReview).toHaveBeenCalledWith("Synthetic batch","seed-20",expect.anything());
});

test("feedback comment requirement and optimistic revision are preserved",async()=>{
  jest.mocked(submitFeedback).mockResolvedValue({});const refresh=jest.fn();
  const app=await render(<FeedbackForm id={id} revision={2} refresh={refresh}/>);
  await fireEvent.press(app.getByRole("button",{name:"OTHER"}));
  expect(app.queryByRole("button",{name:"Submit review feedback"})).toBeNull();
  await fireEvent.changeText(app.getByLabelText("Review comment"),"Synthetic observation");
  await fireEvent.press(app.getByRole("button",{name:"Submit review feedback"}));
  expect(await app.findByText("Review action saved.")).toBeTruthy();
  expect(submitFeedback).toHaveBeenCalledWith(id,expect.objectContaining({expected_revision:2,issue_codes:["OTHER"]}),expect.anything());
});

test("feedback conflict requests inspection instead of overwriting",async()=>{
  jest.mocked(submitFeedback).mockRejectedValue(new ApiError("conflict","stale"));
  const app=await render(<FeedbackForm id={id} revision={0} refresh={jest.fn()}/>);
  await fireEvent.press(app.getByRole("button",{name:"Submit review feedback"}));
  expect(await app.findByText("Review state or revision changed. Refresh, inspect the latest feedback, then try again.")).toBeTruthy();
});

test("incomplete review does not offer finalization",async()=>{
  jest.mocked(reviewBatch).mockResolvedValue({batch,items:[],summary:{...summary,reviewed:0,can_finalize:false}});
  const app=await render(<BatchPage/>);
  expect(await app.findByText("Synthetic review · in_review")).toBeTruthy();
  expect(app.queryByRole("button",{name:"Finalize validation evidence"})).toBeNull();
});

test("finalization requires explicit confirmation",async()=>{
  jest.mocked(batchTransition).mockResolvedValue({});const app=await render(<BatchPage/>);
  await fireEvent.press(await app.findByRole("button",{name:"Finalize validation evidence"}));
  expect(batchTransition).not.toHaveBeenCalled();
  await fireEvent.press(app.getByRole("button",{name:"Confirm finalize"}));
  expect(await app.findByText("Review action saved.")).toBeTruthy();
  expect(batchTransition).toHaveBeenCalledWith(id,"finalize",expect.anything());
});

test("finalized evidence is read-only and shows integrity hash",async()=>{
  jest.mocked(reviewBatch).mockResolvedValue({batch:{...batch,status:"finalized"},items:[],summary});
  jest.mocked(reviewEvidence).mockResolvedValue({manifest_sha256:"a".repeat(64),canonical_manifest:"{}",finalized_at:"2026-11-08",finalized_by:id,evidence_version:"review-evidence-1.0.0",manifest:{limitations:["Demonstration only"],metrics:summary,items:[]}});
  const app=await render(<BatchPage/>);
  expect(await app.findByText(`SHA-256: ${"a".repeat(64)}`)).toBeTruthy();
  expect(app.queryByRole("button",{name:"Finalize validation evidence"})).toBeNull();
  expect(app.queryByRole("button",{name:"Cancel review batch"})).toBeNull();
});
