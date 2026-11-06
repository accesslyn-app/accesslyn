import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import PublicationPreview from "@/app/publication-queue/[id]";
import { ApiError } from "@/services/apiClient";
import { decidePublication, loadPublicationPreview, type Preview } from "@/services/publicationService";

const id = "aa000000-0000-4000-8000-000000000001";
const preview: Preview = {
  report_id: id, facility_id: "94cc7100-65f3-5635-923d-07fdde6923f1",
  facility_name: "Test Clinic", feature_type: "wheelchair_ramp", version: "a".repeat(32),
  current: { is_available: false, measurements: { width_cm: 90 } },
  proposed: { is_available: true, measurements: { width_cm: 120, slope_percent: 8 } },
  has_feature: true, publication_status: "unpublished",
};

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "aa000000-0000-4000-8000-000000000001" }),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ loading: false, session: { access_token: "publication-test-token" } }),
}));
jest.mock("@/lib/supabase", () => ({ getSupabase: jest.fn() }));
jest.mock("@/components/layout/WorkspaceLinks", () => ({ WorkspaceLink: () => null }));
jest.mock("@/services/reportService", () => ({ reportFeatureLabel: () => "Wheelchair ramp" }));
jest.mock("@/services/publicationService", () => ({
  loadPublicationPreview: jest.fn(), decidePublication: jest.fn(),
}));

beforeEach(() => {
  jest.mocked(loadPublicationPreview).mockReset().mockResolvedValue(preview);
  jest.mocked(decidePublication).mockReset();
});

test("publishes only selected fields after confirmation", async () => {
  jest.mocked(loadPublicationPreview).mockResolvedValueOnce(preview)
    .mockResolvedValue({ ...preview, publication_status: "published" });
  jest.mocked(decidePublication).mockResolvedValue({ publication_status: "published" });
  const app = await render(<PublicationPreview />);
  await app.findByText("Width: 90 cm");
  await app.findByText("Width: 120 cm");
  await fireEvent.press(app.getByRole("checkbox", { name: /Slope/ }));
  await fireEvent.changeText(app.getByLabelText("Publication reason"), " Reviewed slope only ");
  await fireEvent.press(app.getByRole("button", { name: "Publish selected fields" }));
  expect(decidePublication).not.toHaveBeenCalled();
  await fireEvent.press(app.getByRole("button", { name: "Confirm publication" }));
  expect(decidePublication).toHaveBeenCalledWith(id, "Reviewed slope only", {
    expected_version: preview.version, include_availability: false, measurement_keys: ["slope_percent"],
  }, expect.anything());
  expect(await app.findByText("This report has been published.")).toBeTruthy();
});

test("dismissal requires a reason and refreshes a stale candidate", async () => {
  jest.mocked(decidePublication).mockRejectedValue(new ApiError("conflict", "Stale candidate"));
  const app = await render(<PublicationPreview />);
  await fireEvent.press(await app.findByRole("button", { name: "Dismiss candidate" }));
  expect(await app.findByText("Enter a reason first.")).toBeTruthy();
  await fireEvent.changeText(app.getByLabelText("Publication reason"), "Insufficient evidence");
  await fireEvent.press(app.getByRole("button", { name: "Dismiss candidate" }));
  await fireEvent.press(app.getByRole("button", { name: "Confirm dismissal" }));
  expect(decidePublication).toHaveBeenCalledWith(id, "Insufficient evidence", null, expect.anything());
  expect(await app.findByText("This candidate or its facility values changed. Review the refreshed preview.")).toBeTruthy();
});
