import { authenticatedGet, authenticatedRequest } from "./apiClient";
import type { FeatureType } from "./facilityService";

export type ScoreExplanation = {
  schema_version: string; coverage_threshold: number | null;
  evaluated_categories: number; modeled_categories: number;
  reason_codes: string[]; summary: string;
  categories: {
    category: FeatureType; label: string; applicability: "published_present" | "unresolved";
    outcome: string; included_in_score: boolean; included_in_evaluated_coverage: boolean;
    included_in_coverage_denominator: boolean; weight: number; numerator_contribution: number | null;
    reason_code: string; rules: string[]; message: string; limitations: string[];
    publications: { id: string; published_at: string }[];
  }[];
};

export type ScoreResult = {
  explanation?: ScoreExplanation;
  facility_id: string; engine_version: string; scoring_model_version: string; ontology_version: string;
  catalog_version: string; input_fingerprint: string;
  status: "computed" | "insufficient_coverage" | "unsupported";
  score: number | null; coverage: number; applicability_complete: boolean;
  evaluated_weight: number; modeled_weight: number; disclaimer: string; outside_model: FeatureType[];
  components: {
    feature_type: FeatureType; weight: number;
    outcome: "pass" | "fail" | "unknown" | "unsupported" | "invalid_input" | "not_applicable";
    explanation: string; contribution: number | null;
    evaluations: {
      rule_id: string | null; rule_version: string | null; outcome: string;
      property: string | null; input_value: number | boolean | null; unit: string | null;
      explanation: string; source: { title: string; url: string; section: string } | null;
    }[];
  }[];
};
type Record = { id: string; calculated_at: string; result: ScoreResult; stale: boolean };
export type ScoreDetail = Record & {
  explanation?: ScoreExplanation;
  input_snapshot: { features: {
    id: string; feature_type: FeatureType; published_at: string;
    publications: { id: string; published_at: string }[];
  }[] };
};
export const scoreStatuses = {
  computed: "Demonstration score computed",
  insufficient_coverage: "More published evidence needed",
  unsupported: "Scoring rules unavailable",
};
export const componentOutcomes = {
  pass: "Demo rules passed", fail: "Demo rules failed", unknown: "Missing evidence",
  unsupported: "Unsupported", invalid_input: "Invalid measurement", not_applicable: "Applicability unresolved",
};

const facilityPath = (id: string) => `/api/v1/admin/facilities/${id}`;

export async function loadScore(id: string, offset: number, signal: AbortSignal) {
  const [preview, history] = await Promise.all([
    authenticatedGet<ScoreResult & { can_save: boolean }>(`${facilityPath(id)}/accessibility-score/preview`, signal),
    authenticatedGet<{ data: Record[] }>(`${facilityPath(id)}/accessibility-scores?limit=20&offset=${offset}`, signal),
  ]);
  return { preview, history: history.data };
}
export function saveScore(id: string, result: ScoreResult, signal: AbortSignal) {
  return authenticatedRequest<{ score_id: string; reused: boolean }>(
    `${facilityPath(id)}/accessibility-scores`, signal,
    { method: "POST", contentType: "application/json", body: JSON.stringify({
      scoring_model_version: result.scoring_model_version, expected_input_fingerprint: result.input_fingerprint,
    }) },
  );
}
export function loadScoreDetail(id: string, signal: AbortSignal) {
  return authenticatedGet<ScoreDetail>(`/api/v1/admin/accessibility-scores/${id}`, signal);
}
