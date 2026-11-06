import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import FacilityOntologyEvaluation from "@/app/ontology-evaluations/[id]";
import { loadFacilityEvaluation, type FacilityEvaluation } from "@/services/ontologyService";

const result: FacilityEvaluation = {
  facility_id: "94cc7100-65f3-5635-923d-07fdde6923f1",
  facility_name: "Test Clinic", ontology_version: "1.0.0", catalog_version: "1.0.0",
  results: [{
    feature_type: "wheelchair_ramp", property: "slope_percent", rule_id: "RAMP_SLOPE_DEMO_001",
    rule_version: "1.0.0", outcome: "fail", input_value: 11.5, unit: "percent", threshold: 8.33,
    operator: "less_than_or_equal", rule_status: "demonstration_only", jurisdiction: "US reference",
    applicability: "Running slope only.", explanation: "The slope exceeds the demonstration threshold.",
    source: { title: "U.S. Access Board", url: "https://www.access-board.gov/ada/", section: "405.2" },
  }],
};
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "94cc7100-65f3-5635-923d-07fdde6923f1" }),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ loading: false, session: { access_token: "ontology-test-token" } }),
}));
jest.mock("@/lib/supabase", () => ({ getSupabase: jest.fn() }));
jest.mock("@/components/layout/WorkspaceLinks", () => ({ WorkspaceLink: () => null }));
jest.mock("@/services/reportService", () => ({ reportFeatureLabel: () => "Wheelchair ramp" }));
jest.mock("@/services/ontologyService", () => ({
  ...jest.requireActual<object>("@/services/ontologyService"), loadFacilityEvaluation: jest.fn(),
}));

beforeEach(() => { jest.mocked(loadFacilityEvaluation).mockReset(); });

test("shows a demonstration result, measurement, threshold, and rule source", async () => {
  jest.mocked(loadFacilityEvaluation).mockResolvedValue(result);
  const app = await render(<FacilityOntologyEvaluation />);
  expect(await app.findByText("Demo rule · Fail")).toBeTruthy();
  expect(await app.findByText("Slope: 11.5%")).toBeTruthy();
  expect(await app.findByText("Comparison threshold: ≤ 8.33%")).toBeTruthy();
  expect(await app.findByText("RAMP_SLOPE_DEMO_001 · Version 1.0.0")).toBeTruthy();
  expect(await app.findByText("U.S. Access Board · Section 405.2")).toBeTruthy();
});

test("a failed load can be retried and an empty evaluation is explained", async () => {
  jest.mocked(loadFacilityEvaluation).mockRejectedValueOnce(new Error("Network error"))
    .mockResolvedValue({ ...result, results: [] });
  const app = await render(<FacilityOntologyEvaluation />);
  expect(await app.findByText("Network error")).toBeTruthy();
  await fireEvent.press(app.getByRole("button", { name: "Retry evaluation" }));
  expect(await app.findByText("No published accessibility observations")).toBeTruthy();
});
