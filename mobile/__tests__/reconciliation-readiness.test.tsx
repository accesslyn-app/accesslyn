import { expect, jest, test } from "@jest/globals";
import { render } from "@testing-library/react-native";
import { MetricSummary } from "@/components/scoring/ReconciliationAnalyticsUI";
import { ReadinessSummary } from "@/app/demonstration-readiness";
import type { Metrics } from "@/services/reconciliationReadinessService";
jest.mock("@/lib/supabase", () => ({ getSupabase: jest.fn() }));

const undefinedRatio = { numerator: 0, denominator: 0, value: null };
const metrics: Metrics = {
  eligible_cases: 3, open_cases: 2, awaiting_review: 1, approved_unapplied: 0, awaiting_verification: 1,
  verified_cases: 1, closed_distinct: 0, proposal_count: 4, rejected_proposals: 1,
  completion_rate: { numerator: 1, denominator: 3, value: 1 / 3 },
  rework_rate: undefinedRatio, application_failure_rate: undefinedRatio, overdue_rate: undefinedRatio,
  median_resolution_hours: null, by_status: { verified: 1 }, by_priority: { P0: 1 }, by_age_level: {},
  by_investigator: {},
};

test("metrics distinguish unavailable ratios and case versus proposal counts", async () => {
  const view = await render(<MetricSummary metrics={metrics} />);
  expect(view.getByText("3 eligible cases · 4 proposals · 1 rejected proposals")).toBeTruthy();
  expect(view.getByText("Completion · 33.3% (1/3)")).toBeTruthy();
  expect(view.getByText("Application failures · Unavailable")).toBeTruthy();
});

test("readiness surfaces a pending owner blocker", async () => {
  const view = await render(<ReadinessSummary value={{
    status: "blocked", policy_version: "demonstration-readiness-1.1.0", calculated_at: "2026-11-12T00:00:00Z",
    input_fingerprint: "test", source_fingerprint: "test", findings: [], reconciliation_metrics: metrics,
    provenance: { acceptance_run_id: null },
    blockers: [{ code: "ACCEPTANCE_PENDING", source: "day25", severity: "blocking" }],
  }} />);
  expect(view.getByText("blocked")).toBeTruthy();
  expect(view.getByText("ACCEPTANCE PENDING · blocking")).toBeTruthy();
  expect(view.getByText("day25")).toBeTruthy();
});
