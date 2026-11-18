#!/usr/bin/env bash
# Deploy the web app (Vercel project "spaces-web", root dir = web/) from a clean staging dir.
# Usage: scripts/deploy-web.sh [--prod]   (default: preview). Needs VERCEL_TOKEN.
set -euo pipefail
cd "$(dirname "$0")/.."
S=.deploy-web
rm -rf "$S" && mkdir -p "$S/.vercel"
echo '{"projectId":"prj_AP107knEEczRbkQtscgojMFGeVwv","orgId":"team_DTWQH9jTcdOZnxn3QBBwPhiS","projectName":"spaces-web"}' > "$S/.vercel/project.json"
cp package.json "$S/"
printf 'node_modules\n.next\n.session_secret\n' > "$S/.vercelignore"
tar --exclude node_modules --exclude .next --exclude .env.local --exclude .session_secret -cf - src web legal | tar -xf - -C "$S"
cd "$S"
npx -y vercel@latest deploy --token "$VERCEL_TOKEN" --yes ${1:+--prod} 2>&1 | tail -3
