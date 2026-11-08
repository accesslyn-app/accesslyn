import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import FacilityScoring from "@/app/accessibility-scoring/[id]";
import { loadScore, loadScoreDetail, saveScore, type ScoreResult } from "@/services/scoringService";

const id = "94cc7100-65f3-5635-923d-07fdde6923f1";
const result: ScoreResult = {
  facility_id: id, engine_version: "1.0.0", scoring_model_version: "demo-1.0.0",
  ontology_version: "1.0.0", catalog_version: "1.0.0", input_fingerprint: "a".repeat(64),
  status: "insufficient_coverage", score: null, coverage: 50, applicability_complete: false,
  evaluated_weight: 1, modeled_weight: 2, disclaimer: "Internal demonstration score.", outside_model: [],
  components: [{
    feature_type: "wheelchair_ramp", weight: 1, outcome: "unknown", contribution: null,
    explanation: "Published measurements needed.", evaluations: [],
  }],
};
jest.mock("expo-router", () => ({ useLocalSearchParams: () => ({ id: "94cc7100-65f3-5635-923d-07fdde6923f1" }) }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ loading: false, session: { access_token: "scoring-test-token" } }),
}));
jest.mock("@/lib/supabase", () => ({ getSupabase: jest.fn() }));
jest.mock("@/components/layout/WorkspaceLinks", () => ({ WorkspaceLink: () => null }));
jest.mock("@/services/scoringService", () => ({
  ...jest.requireActual<object>("@/services/scoringService"),
  loadScore: jest.fn(), saveScore: jest.fn(), loadScoreDetail: jest.fn(),
}));
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(loadScore).mockResolvedValue({ preview: { ...result, can_save: true }, history: [] });
});

test("shows missing evidence separately from coverage and a numeric score", async () => {
  const app = await render(<FacilityScoring />);
  expect(await app.findByText("Score: Unavailable")).toBeTruthy();
  expect(await app.findByText("Modeled data coverage: 50% · 1 of 2 weighted categories evaluated")).toBeTruthy();
  expect(await app.findByText("Missing evidence")).toBeTruthy();
  expect(await app.findByText("No saved scores on this page.")).toBeTruthy();
});

test("saving opens the reused historical result and displays stale evidence", async () => {
  jest.mocked(saveScore).mockResolvedValue({ score_id: "snapshot", reused: true });
  jest.mocked(loadScoreDetail).mockResolvedValue({
    id: "snapshot", calculated_at: "2026-11-08T00:00:00Z", stale: true, result,
    input_snapshot: { features: [] },
  });
  const app = await render(<FacilityScoring />);
  await fireEvent.press(await app.findByRole("button", { name: "Save internal snapshot" }));
  expect(saveScore).toHaveBeenCalledWith(id, expect.objectContaining({ input_fingerprint: result.input_fingerprint }), expect.anything());
  expect(await app.findByText("Unchanged evidence. Existing snapshot opened.")).toBeTruthy();
  expect(await app.findByText("Stale snapshot. Published evidence or scoring configuration has changed.")).toBeTruthy();
});

test("explains exclusion, applicability and denominator independently", async () => {
  jest.mocked(loadScore).mockResolvedValue({ preview: { ...result, can_save: true, explanation: {
    schema_version: "1.0.0", coverage_threshold: 80, evaluated_categories: 1, modeled_categories: 2,
    reason_codes: ["INSUFFICIENT_COVERAGE"], summary: "No numeric score. Coverage is 50%.",
    categories: [{ category: "wheelchair_ramp", label: "Wheelchair ramp", applicability: "unresolved",
      outcome: "unknown", included_in_score: false, included_in_evaluated_coverage: false,
      included_in_coverage_denominator: true, weight: 1, numerator_contribution: null,
      reason_code: "CATEGORY_UNKNOWN", rules: [], publications: [], limitations: ["DEMO_RULE_LIMITATION"],
      message: "Published measurements needed.",
    }],
  } }, history: [] });
  const app = await render(<FacilityScoring />);
  expect(await app.findByText("Why this score?")).toBeTruthy();
  expect(await app.findByText("Minimum modeled coverage: 80%")).toBeTruthy();
  expect(await app.findByText("Wheelchair ramp · Excluded from calculation")).toBeTruthy();
  expect(await app.findByText("Coverage denominator: Included")).toBeTruthy();
  expect(await app.findByText("Reason: CATEGORY_UNKNOWN")).toBeTruthy();
  expect(await app.findByText("Score: Unavailable")).toBeTruthy();
});

test("shows a zero score as a valid result rather than missing evidence", async () => {
  jest.mocked(loadScore).mockResolvedValue({ preview: {
    ...result, can_save: false, score: 0, coverage: 100, status: "computed", applicability_complete: true,
  }, history: [] });
  const app = await render(<FacilityScoring />);
  expect(await app.findByText("Score: 0 / 100")).toBeTruthy();
  expect(app.queryByText("Score: Unavailable")).toBeNull();
});
