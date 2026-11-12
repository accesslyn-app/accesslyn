import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { authenticatedGet } from "@/services/apiClient";

const mockSession = jest.fn<() => Promise<{
  data: { session: { access_token: string } | null };
  error: null;
}>>();
jest.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ auth: { getSession: mockSession } }),
}));

const mockFetch = jest.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
const originalFetch = globalThis.fetch;
const originalUrl = process.env.EXPO_PUBLIC_API_URL;
const signal = () => new AbortController().signal;

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = "http://localhost:8000";
  globalThis.fetch = mockFetch;
  mockFetch.mockReset();
  mockSession.mockResolvedValue({ data: { session: { access_token: "test-token" } }, error: null });
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = originalUrl;
});

test("forwards the current session token and parses an authenticated response", async () => {
  mockFetch.mockResolvedValue(new Response('{"authorized":true,"role":"admin"}'));
  await expect(authenticatedGet("/api/v1/admin/status", signal()))
    .resolves.toEqual({ authorized: true, role: "admin" });
  expect(mockFetch).toHaveBeenCalledWith("http://localhost:8000/api/v1/admin/status", expect.objectContaining({
    headers: { Accept: "application/json", Authorization: "Bearer test-token" },
    redirect: "error",
  }));
});

test("does not call the API without a session", async () => {
  mockSession.mockResolvedValue({ data: { session: null }, error: null });
  await expect(authenticatedGet("/api/v1/users/me", signal())).rejects.toMatchObject({ problem: "unauthorized" });
  expect(mockFetch).not.toHaveBeenCalled();
});

test.each([[401, "unauthorized"], [403, "forbidden"], [503, "unavailable"]])(
  "maps HTTP %s to a safe %s error",
  async (status, problem) => {
    mockFetch.mockResolvedValue(new Response("private upstream detail", { status }));
    await expect(authenticatedGet("/api/v1/users/me", signal())).rejects.toMatchObject({ problem });
  },
);

test("network failures receive a retryable message", async () => {
  mockFetch.mockRejectedValue(new TypeError("network connection lost"));
  await expect(authenticatedGet("/api/v1/users/me", signal()))
    .rejects.toThrow("Could not reach the Accesslyn API.");
});

test("a failed read can be retried after the connection returns", async () => {
  mockFetch
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(new Response('{"id":"test"}'));
  await expect(authenticatedGet("/api/v1/users/me", signal()))
    .rejects.toMatchObject({ problem: "unavailable" });
  expect(mockFetch).toHaveBeenCalledTimes(1);
  await expect(authenticatedGet("/api/v1/users/me", signal())).resolves.toEqual({ id: "test" });
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

test("invalid analytics filters do not show report-form guidance or upstream details", async () => {
  mockFetch.mockResolvedValue(new Response("private validation detail", { status: 422 }));
  await expect(authenticatedGet("/api/v1/admin/facility-reconciliation/analytics", signal()))
    .rejects.toMatchObject({ problem: "invalid", message: "Check the values you entered and try again." });
});

test("version conflicts tell the caller to refresh without exposing upstream details", async () => {
  mockFetch.mockResolvedValue(new Response("private conflict detail", { status: 409 }));
  await expect(authenticatedGet("/api/v1/admin/demonstration-readiness/reports/test", signal()))
    .rejects.toMatchObject({ problem: "conflict", message: expect.stringContaining("Refresh") });
});
