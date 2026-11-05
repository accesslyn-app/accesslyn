import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import ReviewRoute from "@/app/review-reports/[id]";
import { ApiError } from "@/services/apiClient";
import { loadReviewDetail, submitDecision, type ReviewDetail } from "@/services/moderationService";

const id = "aa000000-0000-4000-8000-000000000001";
const pending: ReviewDetail = {
  id, facility_id: "94cc7100-65f3-5635-923d-07fdde6923f1", facility_name: "Test Clinic",
  feature_type: "wheelchair_ramp", status: "pending", created_at: "2026-11-05T12:00:00Z",
  observation: "Test observation", is_available: true, measurements: { width_cm: 120 },
  image_count: 0, review: null,
};
const decided = {
  ...pending, status: "verified" as const,
  review: { reviewed_by: null, reviewed_at: "2026-11-05T12:30:00Z", review_note: "Evidence reviewed" },
};

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "aa000000-0000-4000-8000-000000000001" }),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ loading: false, session: { access_token: "moderation-test-token" } }),
}));
jest.mock("@/lib/supabase", () => ({ getSupabase: jest.fn() }));
jest.mock("@/components/layout/WorkspaceLinks", () => ({ WorkspaceLink: () => null }));
jest.mock("@/components/reports/ReportPhotos", () => ({ ReportPhotos: () => null }));
jest.mock("@/services/reportService", () => ({
  reportFeatureLabel: () => "Wheelchair ramp",
  reportStatuses: { pending: "Pending", verified: "Verified", rejected: "Rejected" },
}));
jest.mock("@/services/moderationService", () => ({
  loadReviewDetail: jest.fn(), submitDecision: jest.fn(),
}));

beforeEach(() => {
  jest.mocked(loadReviewDetail).mockReset().mockResolvedValueOnce(pending).mockResolvedValue(decided);
  jest.mocked(submitDecision).mockReset();
});

test("requires a note and explicit confirmation before saving a decision", async () => {
  jest.mocked(submitDecision).mockResolvedValue({ report_id: id, status: "verified", reviewed_at: decided.review.reviewed_at });
  const app = await render(<ReviewRoute />);
  await fireEvent.press(await app.findByRole("button", { name: /^Approve$/ }));
  expect(await app.findByText("Enter a review note before choosing a decision.")).toBeTruthy();
  await fireEvent.changeText(app.getByLabelText("Review note"), "  Evidence reviewed  ");
  await fireEvent.press(app.getByRole("button", { name: /^Approve$/ }));
  expect(submitDecision).not.toHaveBeenCalled();
  await fireEvent.press(app.getByRole("button", { name: "Confirm approval" }));
  expect(submitDecision).toHaveBeenCalledWith(id, "approve", "Evidence reviewed", expect.anything());
  expect(await app.findByText("Status: Verified")).toBeTruthy();
  expect(app.queryByRole("button", { name: /^Approve$/ })).toBeNull();
});

test("refreshes after a stale decision conflict", async () => {
  jest.mocked(submitDecision).mockRejectedValue(new ApiError("conflict", "Stale decision"));
  const app = await render(<ReviewRoute />);
  await app.findByRole("button", { name: /^Reject$/ });
  await fireEvent.changeText(app.getByLabelText("Review note"), "Conflicting review");
  await fireEvent.press(app.getByRole("button", { name: /^Reject$/ }));
  await fireEvent.press(app.getByRole("button", { name: "Confirm rejection" }));
  expect(await app.findByText("This report has already been reviewed. The latest status is loading.")).toBeTruthy();
  expect(await app.findByText("Status: Verified")).toBeTruthy();
});
