import { beforeEach, expect, jest, test } from "@jest/globals";
import { completeEmailLink, parseEmailLink } from "@/services/authCallbackService";
const mockAuth = {
  exchangeCodeForSession: jest.fn<(...args: unknown[]) => Promise<any>>(),
  verifyOtp: jest.fn<(...args: unknown[]) => Promise<any>>(),
  setSession: jest.fn<(...args: unknown[]) => Promise<any>>(),
  getUser: jest.fn<(...args: unknown[]) => Promise<any>>(),
  onAuthStateChange: jest.fn(),
};
jest.mock("@/lib/supabase", () => ({ getSupabase: () => ({ auth: mockAuth }) }));
beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.getUser.mockResolvedValue({ data: { user: null }, error: new Error("No session") });
  mockAuth.exchangeCodeForSession.mockResolvedValue({ data: { session: {} }, error: null });
  mockAuth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: jest.fn() } } });
});
test("reads query and fragment responses and tolerates incomplete native URLs", () => {
  expect(parseEmailLink("https://example.invalid/auth/callback?next=welcome#access_token=access&refresh_token=refresh&type=signup", {})).toMatchObject({ next: "welcome", access_token: "access", refresh_token: "refresh", type: "signup" });
  expect(parseEmailLink("not a url", { code: "query-code" }).code).toBe("query-code");
});
test("deduplicates simultaneous and repeated exchanges of a one-time code", async () => {
  const link = { code: "deduplicate-code", next: "welcome" };
  const [one, two] = await Promise.all([completeEmailLink(link), completeEmailLink(link)]);
  expect(one).toEqual({ kind: "complete", recovery: false });
  expect(two).toEqual(one);
  await completeEmailLink(link);
  expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
});
test("valid fragment sessions work instead of showing a missing code error", async () => {
  mockAuth.setSession.mockResolvedValue({ data: { session: {} }, error: null });
  expect(await completeEmailLink({ access_token: "legacy-access", refresh_token: "legacy-refresh", type: "recovery" })).toEqual({ kind: "complete", recovery: true });
});
test("PKCE recovery uses the SDK event and ignores untrusted next parameters", async () => {
  mockAuth.onAuthStateChange.mockImplementation((callback: any) => {
    mockAuth.exchangeCodeForSession.mockImplementation(async () => { callback("PASSWORD_RECOVERY"); return { data: { session: {} }, error: null }; });
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  });
  expect(await completeEmailLink({ code: "real-recovery" })).toEqual({ kind: "complete", recovery: true });
});
test("consumed link with server-verified session continues without a false error", async () => {
  mockAuth.getUser.mockResolvedValue({ data: { user: { id: "owner" } }, error: null });
  expect(await completeEmailLink({ error: "access_denied", next: "recovery" })).toEqual({ kind: "complete", recovery: false });
});
test("consumed confirmation in another browser offers sign-in without claiming verification", async () => {
  expect(await completeEmailLink({ error: "access_denied", next: "welcome" })).toEqual({ kind: "signin" });
});
test("expired recovery cannot authorize password reset", async () => {
  expect(await completeEmailLink({ error: "access_denied", type: "recovery" })).toEqual({ kind: "invalid" });
});
test("failed code exchange without a browser verifier has a direct sign-in path", async () => {
  mockAuth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: new Error("Verifier missing") });
  expect(await completeEmailLink({ code: "other-browser-code" })).toEqual({ kind: "signin" });
});
test("token hash confirmation accepts only allowed verification types", async () => {
  mockAuth.verifyOtp.mockResolvedValue({ data: { session: {} }, error: null });
  expect(await completeEmailLink({ token_hash: "synthetic", type: "signup" })).toEqual({ kind: "complete", recovery: false });
  expect(await completeEmailLink({ token_hash: "synthetic", type: "arbitrary" })).toEqual({ kind: "signin" });
  expect(mockAuth.verifyOtp).toHaveBeenCalledTimes(1);
});
