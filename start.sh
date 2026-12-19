#!/bin/sh
# One command to run Nayuva AI locally.
#   ./start.sh         install what is missing, then start the app on http://localhost:8080
#   ./start.sh test    install what is missing, then run every test with the coverage report
set -e
cd "$(dirname "$0")"

command -v node >/dev/null 2>&1 || { echo "Node.js 22 or newer is required: https://nodejs.org" >&2; exit 1; }
major=$(node -p "process.versions.node.split('.')[0]")
[ "$major" -ge 22 ] || { echo "Node.js 22 or newer is required (found $(node -v))." >&2; exit 1; }

# Secrets live in .env.local, which git ignores. The first run creates it from the template.
if [ ! -f .env.local ]; then cp .env.example .env.local; echo "Created .env.local from .env.example. Add your keys there."; fi

if [ ! -d node_modules ]; then
  echo "Installing dependencies..."
  if command -v bun >/dev/null 2>&1; then bun install --frozen-lockfile; else npm install --no-audit --no-fund; fi
fi

if [ "$1" = "test" ]; then exec npm run test:coverage; fi

# Server code reads its settings from the environment. Empty lines in .env.local never replace a value from .env.
set -a
. ./.env
for line in $(grep -E '^[A-Z_]+=.+' .env.local || true); do eval "$line"; done
set +a

[ -n "$SUPABASE_SERVICE_ROLE_KEY" ] || echo "Note: SUPABASE_SERVICE_ROLE_KEY is empty in .env.local, so the pages open but sign-in will not work."
[ -n "$SARVAM_API_KEY" ] || echo "Note: SARVAM_API_KEY is empty in .env.local, so voice, read aloud and AI summaries are switched off."

echo "Starting Nayuva AI on http://localhost:${PORT:-8080}"
exec npx vite dev --host 0.0.0.0 --port "${PORT:-8080}"
