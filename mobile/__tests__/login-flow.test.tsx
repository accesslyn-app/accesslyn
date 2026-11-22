import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import Login from "@/app/(auth)/login";
import { signIn } from "@/services/authService";
jest.mock("@/services/authService", () => ({ signIn: jest.fn() }));
beforeEach(() => { jest.clearAllMocks(); });
test("sign-in keeps confirmation automatic without a separate email-request control", async () => {
  jest.mocked(signIn).mockResolvedValue("confirmation-required");
  await render(<Login />);
  expect(signIn).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Resend confirmation email" })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Email address"), "pending@example.invalid");
  await fireEvent.changeText(screen.getByLabelText("Password"), "test-only-value");
  await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByText(/Check your inbox and spam folder/);
  expect(screen.getByLabelText("Password").props.value).toBe("");
  expect(signIn).toHaveBeenCalledTimes(1);
});
test("invalid credentials do not show a confirmation-success message", async () => {
  jest.mocked(signIn).mockRejectedValue(new Error("Sign-in failed. Check your email and password."));
  await render(<Login />);
  await fireEvent.changeText(screen.getByLabelText("Email address"), "member@example.invalid");
  await fireEvent.changeText(screen.getByLabelText("Password"), "incorrect");
  await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByText("Sign-in failed. Check your email and password.");
  expect(screen.queryByText(/Check your inbox and spam folder/)).toBeNull();
});
