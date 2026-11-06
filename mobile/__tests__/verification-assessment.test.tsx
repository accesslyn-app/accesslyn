import { expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import { VerificationAssessment } from "@/components/reports/VerificationAssessment";
import { loadAssessment, loadAssessments, runAssessment } from "@/services/verificationService";

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: { access_token: "test-token" } }),
}));
jest.mock("@/lib/supabase", () => ({ getSupabase: jest.fn() }));
jest.mock("@/services/verificationService", () => ({
  ...jest.requireActual<object>("@/services/verificationService"),
  loadAssessment: jest.fn(), loadAssessments: jest.fn(), runAssessment: jest.fn(),
}));

test("runs the assessment and displays its advisory result and staleness", async () => {
  jest.mocked(loadAssessments).mockResolvedValue({ can_run: true, data: [] });
  jest.mocked(runAssessment).mockResolvedValue({ assessment_id: "assessment", reused: true });
  jest.mocked(loadAssessment).mockResolvedValue({
    id: "assessment", stale: true,
    input_snapshot: {
      status: "pending", is_available: true, measurements: {}, published: null,
      image_ids: [], analyses: [],
    },
    result: {
      outcome: "insufficient_evidence", ontology_version: "1", catalog_version: "1",
      engine_version: "1", evaluations: [],
      reasons: [{ code: "MISSING_BASELINE", message: "No published baseline." }],
    },
  });
  const app = await render(<VerificationAssessment reportId="report" />);
  await fireEvent.press(await app.findByRole("button", { name: "Run assessment" }));
  expect(runAssessment).toHaveBeenCalledWith("report", expect.anything());
  expect(await app.findByText("Evidence is unchanged. Opened the existing assessment.")).toBeTruthy();
  expect(await app.findByText("MISSING_BASELINE · No published baseline.")).toBeTruthy();
  expect(await app.findByText("Stale assessment. Evidence or rule versions have changed.")).toBeTruthy();
});
