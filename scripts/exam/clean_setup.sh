#!/usr/bin/env bash
# Each invocation creates an independent source tree without private env files.
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
if [[ $# -ne 1 || "$1" != /tmp/accesslyn-exam-* ]]; then
  echo "Choose a new /tmp/accesslyn-exam-* directory." >&2
  exit 2
fi
target="$1"
mkdir "$target"
git -C "$repo" archive HEAD | tar -x -C "$target"
date -u +%FT%TZ > "$target/setup-started.txt"
python3 --version
node --version
npm --version
python3 -m venv --without-pip "$target/backend/.venv"
python3 - "$target/pip.pyz" <<'PY'
import sys
from urllib.request import urlretrieve
urlretrieve("https://bootstrap.pypa.io/pip/pip.pyz", sys.argv[1])
PY
"$target/backend/.venv/bin/python" "$target/pip.pyz" install -q -r "$target/backend/requirements-dev.txt"
(
  cd "$target/backend"
  .venv/bin/python -m ruff check app tests
  .venv/bin/python -m pytest -q
)
(
  cd "$target/mobile"
  npm ci --cache "$target/npm-cache" --no-audit --no-fund
  # Expo generates typed routes when starting. This setup starts it later.
  npm run lint
  npm test -- --runInBand
)
date -u +%FT%TZ > "$target/setup-completed.txt"
printf 'Clean install completed in %s\n' "$target"
