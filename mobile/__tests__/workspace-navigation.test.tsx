jest.mock("@/lib/supabase",()=>({getSupabase:jest.fn()}));
import { beforeEach, expect, jest, test } from "@jest/globals";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import AccountSettings from "@/app/account-settings";
import Root from "@/app/_layout";
import Entry from "@/app/index";
import UserLayout from "@/app/(user)/_layout";
import AdminLayout from "@/app/(admin)/_layout";
import Home from "@/app/(user)/home";
import Map from "@/app/(user)/map";
import Profile from "@/app/(user)/profile";
import Dashboard from "@/app/(admin)/dashboard";
import ReviewReports from "@/app/(admin)/review-reports";

import AuthLayout from "@/app/(auth)/_layout";

import Facilities from "@/app/(user)/facilities";

import Reports from "@/app/(user)/reports";

import ManageFacilities from "@/app/(admin)/manage-facilities";

import AdminProfile from "@/app/(admin)/admin-profile";

let mockRole: "user" | "admin" | undefined;
jest.mock("@/contexts/AuthContext", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({
    loading: false,
    session: mockRole ? { access_token: "mock-token", user: { email: "test@example.invalid" } } : null,
    profile: mockRole ? { full_name: "Test Member", role: mockRole } : null,
  }),
}));
jest.mock("@/services/authService", () => ({ signOut: jest.fn() }));
jest.mock("@/components/map/AccesslynMap", () => ({ AccesslynMap: () => null }));
jest.mock("@/services/reportService", () => ({
  reportPageSize: 20, loadMyReports: async () => ({ data: [] }),
  reportStatuses: { pending: "Pending", verified: "Verified", rejected: "Rejected" },
}));
jest.mock("@/services/publicationService", () => ({ loadPublicationCount: async () => ({ total: 0 }) }));
jest.mock("@/services/moderationService", () => ({
  reviewPageSize: 20, loadDashboard: async () => ({}), loadReviewQueue: async () => ({ data: [] }),
}));
jest.mock("@/services/facilityService", () => ({ facilityPageSize: 25, loadFacilityPage: async () => [] }));
jest.mock("@/services/mapService", () => ({ loadMapMarkers: async () => [] }));
jest.mock("@/services/accountProfileService", () => ({
  getAccountProfile: async () => ({ id: "test-profile", full_name: "Test Member", role: mockRole, bio: "", avatar_url: null, has_avatar: false,
    created_at: "2026-11-01T12:00:00Z", updated_at: "2026-11-01T12:00:00Z", contribution_count: 0 }),
}));
jest.mock("@/services/backendService", () => ({
  getBackendProfile: async () => ({ full_name: "Test Member", role: mockRole }),
  getAdminStatus: async () => ({ authorized: true, role: "admin" }),
}));

function Login() {
  return <Text>Sign in</Text>;
}

const routes = {
  "facility-quality/index": () => <Text>Protected quality</Text>,
  "facility-quality/duplicates": () => <Text>Protected duplicates</Text>,
  "facility-quality/findings/[findingId]": () => <Text>Protected finding</Text>,
  "remediation-analytics": () => <Text>Protected analytics</Text>,
  "internal-readiness": () => <Text>Protected readiness</Text>,
  "account-settings": AccountSettings,
  _layout: Root,
  index: Entry,
  "(auth)/_layout": AuthLayout,
  "(auth)/login": Login,
  "(user)/_layout": UserLayout,
  "(user)/home": Home,
  "(user)/map": Map,
  "(user)/facilities": Facilities,
  "(user)/reports": Reports,
  "(user)/profile": Profile,
  "(admin)/_layout": AdminLayout,
  "(admin)/dashboard": Dashboard,
  "(admin)/review-reports": ReviewReports,
  "(admin)/manage-facilities": ManageFacilities,
  "(admin)/admin-profile": AdminProfile,
  "facilities/[id]": () => <Text>Protected facility details</Text>,
  "facilities/[id]/report": () => <Text>Protected report form</Text>,
  "reports/[id]": () => <Text>Protected report details</Text>,
  "review-reports/[id]": () => <Text>Protected moderation details</Text>,
  "publication-queue/index": () => <Text>Protected publication queue</Text>,
  "publication-queue/[id]": () => <Text>Protected publication preview</Text>,
  "publication-history": () => <Text>Protected publication history</Text>,
  "remediations/index": () => <Text>Protected remediations</Text>,
  "remediations/[id]": () => <Text>Protected remediation case</Text>,
  "scoring-reviews/index": () => <Text>Protected quality reviews</Text>,
  "scoring-reviews/[id]": () => <Text>Protected review batch</Text>,
  "scoring-reviews/items/[id]": () => <Text>Protected review item</Text>,
  "accessibility-scoring/index": () => <Text>Protected scoring selection</Text>,
  "accessibility-scoring/[id]": () => <Text>Protected scoring details</Text>,
  "ontology-evaluations/index": () => <Text>Protected ontology evaluations</Text>,
  "ontology-evaluations/[id]": () => <Text>Protected ontology details</Text>,
  "auth/callback": Login,
  "update-password": Login,
};

beforeEach(() => { mockRole = undefined; });

test("signed-out users cannot open community routes directly", async () => {
  const app = await renderRouter(routes, { initialUrl: "/map" });
  expect(await app.findByText("Sign in")).toBeTruthy();
  expect(app.getPathname()).toBe("/login");
});

test("a community member cannot open an admin review route directly", async () => {
  mockRole = "user";
  const app = await renderRouter(routes, { initialUrl: "/review-reports" });
  expect(await app.findByText("Hello, Test.")).toBeTruthy();
  expect(app.getPathname()).toBe("/home");
});

test.each([
  ["/dashboard", "Admin Overview"],
  ["/review-reports", "No reports on this page"],
  ["/manage-facilities", "Manage Facilities"],
  ["/admin-profile", "test@example.invalid"],
])("an administrator can open %s directly", async (path, visibleText) => {
  mockRole = "admin";
  const app = await renderRouter(routes, { initialUrl: path });
  expect(await app.findByText(visibleText)).toBeTruthy();
  expect(app.getPathname()).toBe(path);
});

test("signed-out users cannot open facility details directly", async () => {
  const app = await renderRouter(routes, { initialUrl: "/facilities/94cc7100-65f3-5635-923d-07fdde6923f1" });
  expect(await app.findByText("Sign in")).toBeTruthy();
  expect(app.getPathname()).toBe("/login");
});

test("a community member cannot open an admin report deep link", async () => {
  mockRole = "user";
  const app = await renderRouter(routes, { initialUrl: "/review-reports/94cc7100-65f3-5635-923d-07fdde6923f1" });
  expect(await app.findByText("Hello, Test.")).toBeTruthy();
  expect(app.getPathname()).toBe("/home");
});

test("a community member cannot open the ontology inspection deep link", async () => {
  mockRole = "user";
  const app = await renderRouter(routes, { initialUrl: "/ontology-evaluations/94cc7100-65f3-5635-923d-07fdde6923f1" });
  expect(await app.findByText("Hello, Test.")).toBeTruthy();
  expect(app.getPathname()).toBe("/home");
});

test("a community member cannot open internal scoring", async () => {
  mockRole = "user";
  const app = await renderRouter(routes, { initialUrl: "/accessibility-scoring/94cc7100-65f3-5635-923d-07fdde6923f1" });
  expect(await app.findByText("Hello, Test.")).toBeTruthy();
  expect(app.getPathname()).toBe("/home");
});


test.each(["/scoring-reviews", "/scoring-reviews/94cc7100-65f3-5635-923d-07fdde6923f1", "/scoring-reviews/items/94cc7100-65f3-5635-923d-07fdde6923f1"])("community cannot open %s", async (path) => {
  mockRole = "user";
  const app = await renderRouter(routes, { initialUrl: path });
  expect(await app.findByText("Hello, Test.")).toBeTruthy();
  expect(app.getPathname()).toBe("/home");
});


test.each(["/remediations", "/remediations/94cc7100-65f3-5635-923d-07fdde6923f1"])("community cannot open %s", async (path) => {
 mockRole="user";const app=await renderRouter(routes,{initialUrl:path});
 expect(await app.findByText("Hello, Test.")).toBeTruthy();expect(app.getPathname()).toBe("/home");
});

 test.each(["/remediation-analytics","/internal-readiness"])("community denied Day22 %s",async(path)=>{mockRole="user";const app=await renderRouter(routes,{initialUrl:path});expect(await app.findByText("Hello, Test.")).toBeTruthy();});

test.each(["/facility-quality","/facility-quality/duplicates","/facility-quality/findings/d2400024-0000-4000-8000-000000000003"])("community cannot open quality %s",async(path)=>{mockRole="user";const app=await renderRouter(routes,{initialUrl:path});expect(await app.findByText("Hello, Test.")).toBeTruthy();expect(app.getPathname()).toBe("/home");});


test("account settings cannot be opened by a signed-out visitor", async () => {
  mockRole = undefined;
  const app = await renderRouter(routes, { initialUrl: "/account-settings" });
  expect(app.getByText("Sign in")).toBeTruthy();
  expect(app.queryByLabelText("Current password")).toBeNull();
});
test("community members can open their account settings", async () => {
  mockRole = "user";
  const app = await renderRouter(routes, { initialUrl: "/account-settings" });
  expect(app.getByLabelText("Current password")).toBeTruthy();
});
