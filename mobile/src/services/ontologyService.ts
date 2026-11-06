import { authenticatedGet } from "./apiClient";

export const outcomeLabels = {
  pass: "Pass",
  fail: "Fail",
  unknown: "Missing published measurement",
  not_applicable: "Not applicable",
  invalid_input: "Invalid measurement",
  unsupported: "Rule unavailable",
};

type Evaluation = {
  feature_type: string;
  property: string | null;
  rule_id: string | null;
  rule_version: string | null;
  outcome: keyof typeof outcomeLabels;
  input_value: number | boolean | null;
  unit: string | null;
  threshold: number | null;
  operator: "greater_than_or_equal" | "less_than_or_equal" | null;
  rule_status: string | null;
  jurisdiction: string | null;
  applicability: string | null;
  explanation: string;
  source: { title: string; url: string; section: string } | null;
};

export type FacilityEvaluation = {
  facility_id: string;
  facility_name: string;
  ontology_version: string;
  catalog_version: string;
  results: Evaluation[];
};

export function loadFacilityEvaluation(id: string, signal: AbortSignal) {
  return authenticatedGet<FacilityEvaluation>(`/api/v1/facilities/${id}/accessibility-evaluation`, signal);
}
