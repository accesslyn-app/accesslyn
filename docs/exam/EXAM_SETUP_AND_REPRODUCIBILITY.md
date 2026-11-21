# Exam setup and reproducibility

The exam package uses Python 3.14, Node.js and npm from the recorded evidence.
Install the backend's pinned requirements and the app's committed npm lockfile.
Use PostgreSQL 18/PostGIS 3.6 for the isolated rehearsal.

From a fresh checkout, run these commands.

```bash
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements-dev.txt
cd mobile
npm ci
cd ..
```

Copy the two `.env.example` files to ignored `.env` files and enter the
Supabase project URL and publishable key locally. Put server worker credentials
only in the backend environment. For the phone, set `EXPO_PUBLIC_API_URL` to
the computer's current LAN address. Connect both devices to the same private
network. Add the browser origin and port to backend `CORS_ALLOWED_ORIGINS`.

```bash
cd backend
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

In a second terminal run `npm start -- --port 8082` from `mobile`.
Open the web preview, then Expo Go on Android. Check `/health`, sign in,
open a facility and verify the account role. Restart Expo after changing
the public API URL. Supabase confirmation and recovery links must target
the same approved browser/native callback used by the demo environment.

For automated clean installs run
`bash scripts/exam/clean_setup.sh /tmp/accesslyn-exam-new1` and repeat with
a different fresh directory. Each starts from the exact committed source.
The script downloads pip from its official site, creates an independent
venv, uses `npm ci`, and runs backend/app tests. It intentionally copies
no private environment. Start Expo in that copy to generate typed routes
before running `npm run typecheck`. Record install time and errors.

For a fresh synthetic database, ensure `initdb`, `pg_ctl` and `psql`
are available, then run `bash database/tests/rehearsal/run.sh`. It creates
and removes a socket-only disposable cluster. The fixture manifest records
the stable seed sources. SQL test users have no hosted Auth passwords.
A separate authorized Supabase test environment is required for live
Auth and Storage walkthroughs.

Common recovery steps are to check API health, match CORS origins and
confirm the current LAN address. An unreachable localhost URL on a phone
targets the phone itself. Use the computer address for the phone API.
Use the displayed retry control after restoring connectivity. Preserve a
request UUID after a lost write response so the server can return its
original result.

Build the evidence archive with
`python3 scripts/exam/package.py build /tmp/accesslyn-exam-package`.
Verify it with the same script's `verify` operation. The explicit file
list includes synthetic evidence and documentation. Share source through
the private GitHub repository. Archive contents have individual SHA-256
hashes and manifest/archive digests.

To include the backup video, pass --video /path/to/backup.mp4 when building.

Two fresh source copies completed independent backend and app installations
in 142.13 and 147.55 seconds on the same Ubuntu host. Each passed 355 backend
and 91 app tests. FastAPI health and Expo web returned 200 in each copy.
TypeScript passed after Expo generated routes. These runs establish fresh
workspace reproducibility on this toolchain. A second operating system and
physical Android remain untested.

A separate clean-copy restart returned HTTP 200 after 1.048 seconds for
FastAPI and 1.863 seconds for the Expo HTML entry point. These timings
measure process startup and HTTP availability with dependencies present.
