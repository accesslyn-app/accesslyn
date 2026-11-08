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
