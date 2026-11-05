import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import Map from "@/app/(user)/map";
import { authenticatedGet } from "@/services/apiClient";
import { loadMapMarkers } from "@/services/mapService";

jest.mock("@/services/apiClient", () => ({ authenticatedGet: jest.fn() }));
jest.mock("@/components/map/AccesslynMap", () => ({ AccesslynMap: () => null }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: { access_token: "map-test-token" } }),
}));

const marker = {
  id: "demo-clinic-b",
  name: "Accesslyn Demo Clinic B",
  category: "clinic",
  latitude: 40.1767,
  longitude: 44.4932,
  status: "demo",
  is_demo: true,
};
const response = { source: "demo", count: 1, data: [marker] };
const get = jest.mocked(authenticatedGet);
const signal = new AbortController().signal;

beforeEach(() => { get.mockReset(); });

test("loads and validates labeled demo markers", async () => {
  get.mockResolvedValue(response);
  await expect(loadMapMarkers(signal)).resolves.toEqual([marker]);
  expect(get).toHaveBeenCalledWith("/api/v1/map/markers", signal);
});

test.each([
  { ...response, count: 2 },
  { ...response, data: [{ ...marker, latitude: 91 }] },
  { ...response, data: [{ ...marker, is_demo: false }] },
  { ...response, data: [{ ...marker, category: "constructor" }] },
  { ...response, data: [marker, marker], count: 2 },
])("rejects a malformed or unlabeled marker response", async (payload) => {
  get.mockResolvedValue(payload);
  await expect(loadMapMarkers(signal)).rejects.toThrow("invalid marker data");
});

test("shows details when a demo marker is selected from the accessible list", async () => {
  get.mockResolvedValue(response);
  const app = await render(<Map />);
  await fireEvent.press(await app.findByRole("button", { name: marker.name }));
  expect(await app.findByText("Clinic · Demonstration only")).toBeTruthy();
});

test("offers retry after a failure and handles an empty response", async () => {
  get.mockRejectedValueOnce(new Error("Map service is unavailable"));
  get.mockResolvedValue({ source: "demo", count: 0, data: [] });
  const app = await render(<Map />);
  expect(await app.findByText("Map service is unavailable")).toBeTruthy();
  await fireEvent.press(await app.findByRole("button", { name: "Retry markers" }));
  expect(await app.findByText("No demo markers available")).toBeTruthy();
});
