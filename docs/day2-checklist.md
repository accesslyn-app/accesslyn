# Day 2 checklist

Source: the Day 2 progress lists and Step 1–3 instructions in the chat `Project`.
The retrieved chat ends at Step 3 and outlines authentication/security as the
next step. The remaining access and Storage implementation follows that outline
and the user-approved access rules, rather than a later detailed tutorial.

| Task | Result |
|---|---|
| Supabase project | Existing `accesslyn`, Frankfurt |
| PostGIS | Enabled in `extensions`; geographic generation tested |
| Database architecture | Eight tables, relationships and constraints in migration 002 |
| Core tables | Created and verified in Supabase |
| Database indexes | Nine named indexes verified, including GiST |
| Enable RLS | Enabled on all eight tables; automatically enabled on future public tables |
| Automatic table exposure | Default client grants revoked for new postgres-created tables |
| User roles / registration | Profile trigger; normal-user default; restricted role changes |
| Access policies | Public verified facility data; private reports/photos; administrator review |
| Storage | Private report-images bucket, 10 MiB, JPEG/PNG/WebP, owner/report paths |
| Database operations / security tests | PASS; fixture transaction rolled back |
| Reproducible project files | Migrations 001–005, database tests and documentation |
| GitHub | See Git commit history; publishing requires authenticated repository access |

No permanent administrator account was nominated; promotion instructions are in
`docs/database.md`. This does not block testing the administrator role, which is
covered with a temporary fixture. Mobile UI, FastAPI endpoints, AI verification,
ontology rules and scoring are beyond this Day 2 database checklist.
