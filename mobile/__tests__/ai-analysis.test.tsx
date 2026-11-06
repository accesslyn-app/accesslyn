import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import { ReviewEvidence } from "@/components/reports/ReviewEvidence";
import { loadAnalysisHistory, requestAnalysis } from "@/services/aiAnalysisService";
import { loadReviewPhotos } from "@/services/moderationService";

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: { access_token: "test-token" } }),
}));
jest.mock("@/lib/supabase", () => ({ getSupabase: jest.fn() }));
jest.mock("expo-image", () => ({ Image: "Image" }));
jest.mock("@/services/aiAnalysisService", () => ({
  loadAnalysisHistory: jest.fn(), requestAnalysis: jest.fn(),
}));
jest.mock("@/services/moderationService", () => ({ loadReviewPhotos: jest.fn() }));

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(loadReviewPhotos).mockResolvedValue([{ id: "photo", url: "https://example.invalid/signed" }]);
});

test("queues the selected private photo and renders the advisory result", async () => {
  jest.mocked(loadAnalysisHistory).mockResolvedValueOnce({ enabled: true, data: [] })
    .mockResolvedValue({ enabled: true, data: [{
      id: "job", image_id: "photo", status: "completed", model_id: "accesslyn-mock",
      model_version: "1", prompt_version: "evidence-v1", created_at: "2026-11-06T00:00:00Z",
      completed_at: null, findings: [{
        feature_type: "wheelchair_ramp", visual_presence: "uncertain",
        confidence: null, limitations: ["no_scale"],
      }],
    }] });
  jest.mocked(requestAnalysis).mockResolvedValue({ job_id: "job" });
  const app = await render(<ReviewEvidence id="report" />);
  await fireEvent.press(await app.findByRole("button", { name: "Analyze photo 1" }));
  expect(requestAnalysis).toHaveBeenCalledWith("report", "photo", expect.anything());
  expect(await app.findByText("Demonstration result from the local mock.")).toBeTruthy();
  expect(await app.findByText("The image does not provide a reliable measurement scale.")).toBeTruthy();
});

test("disabled analysis leaves the private photo available", async () => {
  jest.mocked(loadAnalysisHistory).mockResolvedValue({ enabled: false, data: [] });
  const app = await render(<ReviewEvidence id="report" />);
  expect(await app.findByText("New analysis is disabled on this server.")).toBeTruthy();
  expect(await app.findByLabelText("Report photo 1")).toBeTruthy();
  expect(app.queryByRole("button", { name: "Analyze photo 1" })).toBeNull();
});
