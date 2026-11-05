import { beforeEach, expect, jest, test } from "@jest/globals";
import { router } from "expo-router";
import { fireEvent, render } from "@testing-library/react-native";
import Map from "@/app/(user)/map";
import { authenticatedGet } from "@/services/apiClient";
import { initialBounds } from "@/constants/map";
import { loadMapMarkers } from "@/services/mapService";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/services/apiClient", () => ({ authenticatedGet: jest.fn() }));
jest.mock("@/components/map/AccesslynMap", () => ({ AccesslynMap: () => null }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: { access_token: "map-test-token" } }),
}));

const marker = {
  id: "94cc7100-65f3-5635-923d-07fdde6923f1",
  name: "Test Clinic",
  category: "clinic",
  latitude: 40.1767,
  longitude: 44.4932,
  address: "Test Street",
  status: "verified",
};
const response = { count: 1, data: [marker] };
const get = jest.mocked(authenticatedGet);
const signal = new AbortController().signal;

beforeEach(() => { get.mockReset(); });

test("loads and validates published facilities", async () => {
  get.mockResolvedValue(response);
  await expect(loadMapMarkers(initialBounds, signal)).resolves.toEqual([marker]);
  expect(get).toHaveBeenCalledWith(expect.stringContaining("/api/v1/facilities?limit=100&min_lat="), signal);
});

test.each([
  { ...response, count: 2 },
  { ...response, data: [{ ...marker, latitude: 91 }] },
  { ...response, data: [{ ...marker, status: "pending" }] },
  { ...response, data: [{ ...marker, category: "constructor" }] },
  { ...response, data: [marker, marker], count: 2 },
])("rejects a malformed or unlabeled marker response", async (payload) => {
  get.mockResolvedValue(payload);
  await expect(loadMapMarkers(initialBounds, signal)).rejects.toThrow("invalid records");
});

test("opens facility details when selected from the accessible map list", async () => {
  get.mockResolvedValue(response);
  const app = await render(<Map />);
  await fireEvent.press(await app.findByRole("button", { name: marker.name }));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/facilities/[id]", params: { id: marker.id } });
});

test("offers retry after a failure and handles an empty response", async () => {
  get.mockRejectedValueOnce(new Error("Map service is unavailable"));
  get.mockResolvedValue({ count: 0, data: [] });
  const app = await render(<Map />);
  expect(await app.findByText("Map service is unavailable")).toBeTruthy();
  await fireEvent.press(await app.findByRole("button", { name: "Retry facilities" }));
  expect(await app.findByText("No facilities found")).toBeTruthy();
});

test("nearby search uses the map center and a 5 km radius", async () => {
  get.mockResolvedValue(response);
  const app = await render(<Map />);
  await fireEvent.press(await app.findByRole("button", { name: "Search within 5 km of map center" }));
  expect(await app.findByRole("button", { name: marker.name })).toBeTruthy();
  expect(get).toHaveBeenLastCalledWith(expect.stringContaining("radius_m=5000"), expect.anything());
});
