import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { ReportForm } from "@/components/reports/ReportForm";
import { createReport, uploadPhoto } from "@/services/reportService";

const id = "94cc7100-65f3-5635-923d-07fdde6923f1";
const reportId = "aa000000-0000-4000-8000-000000000001";
const report = {
  id: reportId, facility_id: id, facility_name: "Test Clinic", feature_type: "wheelchair_ramp",
  observation: "A ramp is present.", status: "pending" as const, created_at: "2026-11-05T12:00:00Z",
  is_available: null, measurements: {},
};

jest.mock("expo-crypto", () => ({ randomUUID: () => "aa000000-0000-4000-8000-000000000001" }));
jest.mock("expo-image", () => ({ Image: () => null }));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("@/services/apiClient", () => ({ ApiError: Error }));
jest.mock("@/services/reportService", () => ({
  createReport: jest.fn(), uploadPhoto: jest.fn(), maxPhotoBytes: 5 * 1024 * 1024,
  measurementFields: { wheelchair_ramp: ["width_cm", "slope_percent"] },
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(createReport).mockReset().mockResolvedValue(report);
  jest.mocked(uploadPhoto).mockReset().mockResolvedValue({ id: "photo" });
});

test("validates the observation and submits a pending report without photos", async () => {
  const app = await render(<ReportForm id={id} />);
  await fireEvent.press(app.getByRole("button", { name: "Submit report" }));
  expect(await app.findByText("Describe the accessibility feature or obstacle.")).toBeTruthy();
  expect(createReport).not.toHaveBeenCalled();
  await fireEvent.changeText(app.getByLabelText("Observation"), " A ramp is present. ");
  await fireEvent.changeText(app.getByLabelText("Width (cm)"), "120");
  await fireEvent.press(app.getByRole("button", { name: "Submit report" }));
  expect(createReport).toHaveBeenCalledWith(id, {
    request_id: reportId, observation: "A ramp is present.", feature_type: "wheelchair_ramp",
    is_available: null, measurements: { width_cm: 120 },
  }, expect.anything());
  expect(uploadPhoto).not.toHaveBeenCalled();
  expect(router.replace).toHaveBeenCalledWith({ pathname: "/reports/[id]", params: { id: reportId, submitted: "1" } });
});

test("a failed optional photo can be retried without creating a second report", async () => {
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
    canceled: false, assets: [{ uri: "file:///sample.png", width: 2, height: 2, fileSize: 100 }],
  });
  jest.mocked(uploadPhoto).mockRejectedValueOnce(new Error("Connection interrupted."));
  const app = await render(<ReportForm id={id} />);
  await fireEvent.changeText(app.getByLabelText("Observation"), "A ramp is present.");
  await fireEvent.press(app.getByRole("button", { name: "Choose photos" }));
  expect(await app.findByRole("button", { name: "Remove photo 1" })).toBeTruthy();
  await fireEvent.press(app.getByRole("button", { name: "Submit report" }));
  expect(await app.findByText("Report saved. Photo upload did not finish. Connection interrupted.")).toBeTruthy();
  await fireEvent.press(app.getByRole("button", { name: "Retry photo upload" }));
  expect(createReport).toHaveBeenCalledTimes(1);
  expect(uploadPhoto).toHaveBeenCalledTimes(2);
  expect(router.replace).toHaveBeenCalledTimes(1);
});
