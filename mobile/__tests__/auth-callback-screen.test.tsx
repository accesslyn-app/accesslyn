import { expect, jest, test } from "@jest/globals";
import { fireEvent, waitFor } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { Stack } from "expo-router";
import { Text } from "react-native";
import AuthCallback from "@/app/auth/callback";
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ profile: null, loading: false, retry: jest.fn() }) }));
jest.mock("@/services/authCallbackService", () => ({
  parseEmailLink: (_url: unknown, params: unknown) => params,
  completeEmailLink: async () => ({ kind: "signin" }),
}));
test("consumed confirmation offers sign-in and removes sensitive route parameters", async () => {
  const app = await renderRouter({
    _layout: () => <Stack />,
    "auth/callback": AuthCallback,
    index: () => <Text>Sign in page</Text>,
  }, { initialUrl: "/auth/callback?code=synthetic-code&next=welcome&error=access_denied" });
  await app.findByText("Sign in to continue.");
  await waitFor(() => expect(app.getSearchParams()).toEqual({}));
  await fireEvent.press(app.getByRole("button", { name: "Continue to Accesslyn" }));
  expect(await app.findByText("Sign in page")).toBeTruthy();
});
