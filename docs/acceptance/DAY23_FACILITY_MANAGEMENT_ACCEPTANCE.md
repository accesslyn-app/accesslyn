# Day 23 facility management acceptance

2026-11-09. Owner changed Day 23 scope to facility management explicitly in chat.
Baseline: UI refresh PR #20 merged 0cb6915; local a106469. Migration 018 applied.

Completed: admin directory listing with filters/pages, create/edit name/category/
address/description/coordinates, draft/visible/rejected states, public-change review
and confirmation, version conflicts, retry deduplication and atomic audit.
Existing generated PostGIS location and verified-row discovery support the map.
No new accessibility facts or scores; hiding retains existing report/history records.
README, API/database/navigation docs and teammate handoff updated.

Checks: 232 backend tests passed (211 existing + 21 new), 78 app tests passed
(75 existing + 3 editor checks). TypeScript, lint, Ruff check/format passed.
Web/Android exports completed /tmp/accesslyn-day23-build. Live rollback-only SQL
returned `Day23 facility management checks passed`: draft creation, stable retry,
member denial, confirmation requirement, version advancement/stale conflict,
direct service write denial, verified discovery, hidden-row RLS, geography update,
three audited operations and absence of generated accessibility records.
No synthetic facility/user was retained. UI tests verify required location data,
public review/confirmation/versioned payload and confirmation reset after editing.

Direct facility DML is now revoked, superseding Day 2 direct-admin CRUD assumptions;
that historical fixture was not claimed rerun. Existing 232 backend regressions pass.
The navigation suite needed an updated Supabase service mock after replacing the
placeholder with real API loading; corrected before final successful run.

Owner web/Android acceptance pending. Independent multi-session load test and
external PR approval/CI are not claimed. SQL row/advisory locks and sequential retry
conflicts verified. No deployment or public scoring release. Existing real locations
were not edited by testing. Use sourced data and explicit confirmation for real
public directory additions. See FACILITY_MANAGEMENT.md for owner test steps.

Day 23 delivery: [PR #21](https://github.com/accesslyn-app/accesslyn/pull/21)
merged as 2c3626d08663f1696daa2b39177c8556dfc7f23d. Tested local d34edbf
matches remote c51d4e8. Owner acceptance pending. Preview and API health returned 200.

Owner acceptance: confirmed in chat on 2026-11-09 ("everything is perfect").
