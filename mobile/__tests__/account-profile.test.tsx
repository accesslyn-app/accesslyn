import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { ProfileScreen } from "@/components/layout/ProfileScreen";
import { getAccountProfile, removeAvatar, saveAccountProfile, uploadAvatar, type AccountProfile } from "@/services/accountProfileService";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { access_token: "test", user: { email: "member@example.invalid" } }, profile: { role: "user" } }) }));
jest.mock("@/services/authService", () => ({ signOut: jest.fn() }));
jest.mock("@/services/accountProfileService", () => ({ getAccountProfile: jest.fn(), saveAccountProfile: jest.fn(), removeAvatar: jest.fn(), uploadAvatar: jest.fn(), maxAvatarBytes: 2 * 1024 * 1024 }));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("@/components/layout/WorkspaceLinks", () => ({ WorkspaceLink: () => null }));

const account: AccountProfile = { id: "test-member", full_name: "Test Member", role: "user", bio: "About me", avatar_url: null, has_avatar: false,
  created_at: "2026-11-01T12:00:00Z", updated_at: "2026-11-01T12:00:00Z", contribution_count: 7 };
beforeEach(() => { jest.clearAllMocks(); jest.mocked(getAccountProfile).mockResolvedValue(account); });

async function open() {
  await render(<ProfileScreen />);
  await screen.findByText("Test Member");
}

test("shows real contributions, membership date, initials and editable profile", async () => {
  await open();
  expect(screen.getByText("7")).toBeTruthy();
  expect(screen.getByLabelText("Profile initials").props.children).toBe("TM");
  expect(screen.getByText(/Member since/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Edit profile" }));
  await fireEvent.changeText(screen.getByLabelText("Full name"), "New Member");
  await fireEvent.changeText(screen.getByLabelText("Short bio"), "New bio");
  jest.mocked(saveAccountProfile).mockResolvedValue({ ...account, full_name: "New Member", bio: "New bio", updated_at: "2026-11-02T12:00:00Z" });
  await fireEvent.press(screen.getByRole("button", { name: "Save profile" }));
  await screen.findByText("Profile saved.");
  expect(saveAccountProfile).toHaveBeenCalledWith("New Member", "New bio", account.updated_at, expect.any(AbortSignal));
  expect(screen.getByText("New Member")).toBeTruthy();
  expect(screen.queryByLabelText("Short bio")).toBeNull();
});

test("cancel discards edits and blank name cannot be saved", async () => {
  await open();
  await fireEvent.press(screen.getByRole("button", { name: "Edit profile" }));
  await fireEvent.changeText(screen.getByLabelText("Full name"), "   ");
  await fireEvent.press(screen.getByRole("button", { name: "Save profile" }));
  expect(saveAccountProfile).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Cancel editing" }));
  expect(screen.getByText("Test Member")).toBeTruthy();
});

test("photo picker cancellation and oversize files do not upload", async () => {
  await open();
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: true, assets: null });
  await fireEvent.press(screen.getByRole("button", { name: "Add profile photo" }));
  await waitFor(() => expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1));
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets: [{ uri: "file://test.jpg", width: 100, height: 100, fileSize: 3 * 1024 * 1024 }] });
  await fireEvent.press(screen.getByRole("button", { name: "Add profile photo" }));
  await screen.findByText("Choose a profile photo of 2 MB or less.");
  expect(uploadAvatar).not.toHaveBeenCalled();
});

test("photo removal requires confirmation and restores initials", async () => {
  jest.mocked(getAccountProfile).mockResolvedValue({ ...account, has_avatar: true, avatar_url: "https://example.invalid/private-photo" });
  jest.mocked(removeAvatar).mockResolvedValue(account);
  await open();
  await fireEvent.press(screen.getByRole("button", { name: "Remove profile photo" }));
  expect(removeAvatar).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Confirm photo removal" }));
  await screen.findByText("Profile photo removed.");
  expect(screen.getByLabelText("Profile initials")).toBeTruthy();
});
