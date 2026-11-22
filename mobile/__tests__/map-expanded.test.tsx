import { expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import MapScreen from "@/app/(user)/map";
import { initialBounds } from "@/constants/map";
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { access_token: "synthetic" } }) }));
jest.mock("react-native-safe-area-context", () => ({ ...jest.requireActual<typeof import("react-native-safe-area-context")>("react-native-safe-area-context"), SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children }));
const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...args: unknown[]) => mockReplace(...args) } }));
jest.mock("@/services/mapService", () => ({ validBounds: () => true, loadMapMarkers: async () => [] }));
jest.mock("@/components/map/AccesslynMap", () => { const { Text } = jest.requireActual<typeof import("react-native")>("react-native"); return { AccesslynMap: ({ initialViewport, onViewport }: { initialViewport: unknown; onViewport: (bounds: unknown) => void }) =>
  <Text accessibilityLabel="Test map viewport" onPress={() => onViewport({ min_lat: 40.15, max_lat: 40.2, min_lon: 44.4, max_lon: 44.5 })}>{JSON.stringify(initialViewport)}</Text> }; });
test("expanded map preserves the explored area when opened and closed, and reset remains available", async () => {
  await render(<MapScreen />);
  const moved = { min_lat: 40.15, max_lat: 40.2, min_lon: 44.4, max_lon: 44.5 };
  await fireEvent.press(screen.getByLabelText("Test map viewport"));
  await fireEvent.press(screen.getByRole("button", { name: "Open full-screen map" }));
  expect(screen.getByLabelText("Test map viewport").props.children).toBe(JSON.stringify(moved));
  await fireEvent.press(screen.getByRole("button", { name: "Reset view" }));
  expect(screen.getByLabelText("Test map viewport").props.children).toBe(JSON.stringify(initialBounds));
  await fireEvent.press(screen.getByRole("button", { name: "Exit full-screen map" }));
  expect(screen.getByRole("button", { name: "Open full-screen map" })).toBeTruthy();
  expect(screen.getByLabelText("Test map viewport").props.children).toBe(JSON.stringify(initialBounds));
});
