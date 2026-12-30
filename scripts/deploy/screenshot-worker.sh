#!/usr/bin/env bash
# Deploys the screenshot worker and tells the backend where it is. Needs no setup of its own: every deploy
# makes a new shared key (or uses SCREENSHOT_WORKER_SECRET when set) and saves it on both sides.
# Needs CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, SUPABASE_ACCESS_TOKEN and PROJECT_REF. Run from workers/screenshot.
set -euo pipefail

secret="${SCREENSHOT_WORKER_SECRET:-$(openssl rand -hex 32)}"
echo "::add-mask::$secret"

if ! output="$(npx wrangler deploy 2>&1)"; then
  echo "$output"
  # The site works without pictures, so a token that may not deploy workers doesn't fail the whole deploy.
  if grep -qiE "authentication error|code: 10000|code: 9109|workers\.dev subdomain" <<<"$output"; then
    echo "::warning::Pictures of sites are off: Cloudflare refused the screenshot worker. See DEPLOY.md, step 5."
    exit 0
  fi
  echo "::error::The screenshot worker couldn't be deployed. The reason is above."
  exit 1
fi
echo "$output"

url="$(grep -oE "https://[a-z0-9.-]+\.workers\.dev" <<<"$output" | head -1 || true)"
if [ -z "$url" ]; then
  echo "::error::The screenshot worker was deployed, but its address wasn't in the output above."
  exit 1
fi
printf '%s' "$secret" | npx wrangler secret put SCREENSHOT_WORKER_SECRET

# Through a file descriptor, so the keys never show up in the list of running commands.
jq -n --arg url "$url" --arg secret "$secret" '[{name: "SCREENSHOT_WORKER_URL", value: $url}, {name: "SCREENSHOT_WORKER_SECRET", value: $secret}]' \
  | curl --fail-with-body --silent --show-error --retry 3 -X POST "https://api.supabase.com/v1/projects/$PROJECT_REF/secrets" \
      -H @<(printf 'Authorization: Bearer %s' "$SUPABASE_ACCESS_TOKEN") -H "content-type: application/json" --data-binary @-
echo "Pictures of sites are on ($url)."
