import { beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import ReconciliationProposalScreen from "@/app/facility-reconciliation/proposals/[proposalId]";
import { reconciliationAction, reconciliationProposal } from "@/services/facilityReconciliationService";

let mockViewerId = "reviewer";
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ proposalId: "proposal" }),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { access_token: "test" }, profile: { id: mockViewerId } }) }));
jest.mock("@/components/layout/WorkspaceLinks", () => ({ WorkspaceLink: () => null }));
jest.mock("@/services/apiClient", () => ({ authenticatedRequest: jest.fn(), authenticatedGet: jest.fn() }));
jest.mock("@/services/facilityReconciliationService", () => ({
  ...jest.requireActual<object>("@/services/facilityReconciliationService"),
  reconciliationProposal: jest.fn(),
  reconciliationAction: jest.fn(),
}));

const proposal: Awaited<ReturnType<typeof reconciliationProposal>> = {
  case: {
    id: "case", source_finding_id: "finding", facility_id: "facility", candidate_facility_id: null,
    source_facility_version: 1, source_candidate_version: null, assigned_to: "author",
    priority: "P1", status: "proposed", version: 4,
  },
  proposal: {
    id: "proposal", revision: 1, proposed_by: "author", expected_facility_version: 1,
    proposed_changes: { name: "Corrected clinic" }, reason: "Verified facility name",
    before_snapshot: {
      id: "facility", name: "Original clinic", address: "10 Example Street", latitude: 40,
      longitude: 44, category: "clinic", description: "", status: "verified",
      management_version: 1, created_at: "", updated_at: "",
    },
  },
  decision: null,
};

beforeEach(() => {
  mockViewerId = "reviewer";
  jest.clearAllMocks();
  jest.mocked(reconciliationProposal).mockResolvedValue(proposal);
  jest.mocked(reconciliationAction).mockResolvedValue({});
});

test("proposal compares original values and prevents self-review", async () => {
  mockViewerId = "author";
  const screen = await render(<ReconciliationProposalScreen />);
  expect(await screen.findByText("Before name · Original clinic")).toBeTruthy();
  expect(screen.getByText("Proposed name · Corrected clinic")).toBeTruthy();
  expect(screen.getByText("A different administrator must review this proposal.")).toBeTruthy();
  expect(screen.queryByLabelText("Review reason")).toBeNull();
});

test("approved public correction requires explicit confirmation and sends the case version", async () => {
  jest.mocked(reconciliationProposal).mockResolvedValue({
    ...proposal,
    case: { ...proposal.case, status: "approved", version: 5 },
    decision: { reviewer_id: "reviewer", decision: "approved", reason: "Confirmed source" },
  });
  const screen = await render(<ReconciliationProposalScreen />);
  const confirmation = await screen.findByRole("button", { name: "Confirm public directory correction" });
  expect(screen.queryByRole("button", { name: "Apply approved correction" })).toBeNull();
  await fireEvent.press(confirmation);
  await fireEvent.press(screen.getByRole("button", { name: "Apply approved correction" }));
  expect(reconciliationAction).toHaveBeenCalledWith("proposals/proposal/apply", {
    expected_version: 5, confirmed: true, confirmed_public_change: true,
  }, expect.anything());
});
