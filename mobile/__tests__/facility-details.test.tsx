import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import FacilityDetails from "@/app/facilities/[id]";
import { authenticatedGet } from "@/services/apiClient";

const id = "94cc7100-65f3-5635-923d-07fdde6923f1";
const get = jest.mocked(authenticatedGet);

jest.mock("@/components/layout/WorkspaceLinks", () => ({ WorkspaceLink: () => null }));
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "94cc7100-65f3-5635-923d-07fdde6923f1" }),
}));
jest.mock("@/services/apiClient", () => ({ authenticatedGet: jest.fn() }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ loading: false, session: { access_token: "facility-test-token" } }),
}));

const facility = {
  id, name: "Test Clinic", address: "Test Street", category: "clinic",
  description: null, latitude: 40.17, longitude: 44.5, status: "verified",
};

beforeEach(() => { get.mockReset(); });

test("missing accessibility records are described as unknown", async () => {
  get.mockResolvedValueOnce(facility).mockResolvedValueOnce({ facility_id: id, features: [] });
  const app = await render(<FacilityDetails />);
  expect(await app.findByText("Test Clinic")).toBeTruthy();
  expect(await app.findByText("No accessibility information yet")).toBeTruthy();
  expect(await app.findAllByText("Unknown")).toHaveLength(7);
});

test("renders recorded measurements and labels reports unverified", async () => {
  get.mockResolvedValueOnce(facility).mockResolvedValueOnce({
    facility_id: id, features: [
      { feature_type: "wheelchair_ramp", is_available: true, condition: "good", details: { width_cm: 120 } },
      { feature_type: "handrail", is_available: false, condition: "unknown", details: {} },
    ],
  });
  const app = await render(<FacilityDetails />);
  expect(await app.findByText("Width: 120 cm")).toBeTruthy();
  expect(await app.findByText("Reported present · Unverified")).toBeTruthy();
  expect(await app.findByText("Reported absent · Unverified")).toBeTruthy();
});

test("offers to retry unavailable details without showing feature data", async () => {
  get.mockRejectedValueOnce(new Error("Network unavailable"));
  get.mockResolvedValueOnce(facility).mockResolvedValueOnce({ facility_id: id, features: [] });
  const app = await render(<FacilityDetails />);
  expect(await app.findByText("Network unavailable")).toBeTruthy();
  expect(get).toHaveBeenCalledTimes(1);
  await fireEvent.press(await app.findByRole("button", { name: "Retry facility details" }));
  expect(await app.findByText("Test Clinic")).toBeTruthy();
});
