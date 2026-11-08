# Day 4 navigation

Day 4 adds two protected tab layouts on top of the [Day 3 authentication flow](day3-authentication.md).

| Community tab | URL | Behavior |
| --- | --- | --- |
| Home | `/home` | Greeting and links to Map, Facilities, and My Reports |
| Map | `/map` | Location-search preview and map placeholder |
| Facilities | `/facilities` | Search and filter previews with an empty directory |
| Reports | `/reports` | Report-history placeholder and future submission action |
| Profile | `/profile` | Current name, email, role, and sign out |

| Admin tab | URL | Behavior |
| --- | --- | --- |
| Overview | `/dashboard` | Links to Reviews and Facilities |
| Reviews | `/review-reports` | Review-queue placeholder |
| Facilities | `/manage-facilities` | Create/edit directory locations and visibility |
| Profile | `/admin-profile` | Current name, email, role, and sign out |

The root navigator preserves a requested workspace URL while authentication loads.
The workspace renders only a loading screen during that interval. Once the
profile has loaded, community access requires an authenticated profile and admin
access also requires the database-backed `admin` role. Signed-out visitors go to
login. Community users who request an admin URL go to Home. Administrators can
switch workspaces from their profile. Supabase row-level policies enforce access
to database records.

The map, facility directory, report submission, uploads, and moderation are
scheduled for later milestones. This release displays clearly labeled placeholders.

## Verification

- Ran TypeScript validation, Expo lint, automated auth and routing tests, and web
  and Android bundle exports.
- Checked all five community tabs on web with a signed-in account. Refreshing
  Map kept the session and URL. Opening Review Reports directly returned to Home.
- Automated routing checks cover a signed-out deep link, community denial of an
  admin link, and access to all four admin routes with a simulated admin session.
- A live Day 4 administrator pass, device testing, and native email callbacks
  are pending. The Day 3 database authorization tests passed before these
  UI changes.

For manual acceptance, use a community account to open all five tabs and check
the name, email, role, and sign-out action on Profile. Refresh Map while signed
in. Sign out and use browser Back or a protected URL to confirm access is denied.
With an authorized temporary admin account, repeat this for the four admin tabs
and Admin Profile, then restore the original role. Repeat on Android when ready.
