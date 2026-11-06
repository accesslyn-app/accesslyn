# Accessibility ontology and evaluation

Day 12 introduces the versioned RDF/OWL vocabulary in
`backend/app/ontology/accessibility.ttl` and the rule catalog in
`backend/app/ontology/rules.json`. The vocabulary describes facilities,
accessibility features, observations, and measurements. The JSON catalog
records rule IDs, versions, units, thresholds, sources, and applicability.

The evaluator compares published ramp slope (percent), ramp clear width (cm),
and entrance clear opening (cm) with demonstration thresholds. The examples
use U.S. accessibility references. Armenian compliance is outside this scope.
Elevator, tactile paving, and accessible toilet entries are marked research
pending. [U.S. Access Board accessibility standards](https://www.access-board.gov/ada/chapter/ch04/)

Results include the ontology and catalog versions, rule metadata, the
available input, and an explanation. A result can be `pass`, `fail`,
`unknown`, `not_applicable`, `invalid_input`, or `unsupported`.
Only values explicitly listed in the feature's published fields are used.
The evaluation reads existing published facility data and requires no
database migration. It has no effect on review decisions, publication,
ratings, or database records.

## API

- `GET /api/v1/ontology` returns vocabulary metadata for signed-in users.
- `GET /api/v1/ontology/rules` returns catalog entries for signed-in users.
  Use the optional `feature_type` query parameter to filter the catalog.
- `GET /api/v1/facilities/{id}/accessibility-evaluation` returns an
  evaluation for administrators.

## Manual check

On web and Android, sign in as an administrator and open **Dashboard →
Ontology evaluations**. Select a facility with a published ramp or entrance
measurement and verify the displayed input, unit, rule version, result, and
source. Select a facility without published data and verify the empty state.
With a community account, verify the dashboard link is absent and a direct
evaluation URL is denied.
