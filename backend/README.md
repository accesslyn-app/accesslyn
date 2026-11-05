# Accesslyn backend

Run these commands from the `backend` directory with Python 3.14 and pip:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

Fill in `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` using the same project
and public credentials as the Expo app. The issuer defaults to the project URL
followed by `/auth/v1`. Keep the audience at `authenticated` for the current
Supabase project. Use a publishable key.

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Open `http://localhost:8000/health` for process health or
`http://localhost:8000/docs` for the development API explorer. The development
environment example enables API documentation. The server defaults to disabling it.

Run the automated backend suite:

```bash
python -m pip install -r requirements-dev.txt
python -m ruff check app tests
python -m pytest -q
```

See [API contracts](../docs/api.md), [backend design](../docs/backend.md),
and [web and Android setup](../docs/deployment.md).
