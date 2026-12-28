#!/usr/bin/env bash
# Connects the Telegram bot to the bots function and fills in its profile. Needs TELEGRAM_BOT_TOKEN and SUPABASE_URL.
set -euo pipefail
source "$(dirname "$0")/telegram-secrets.sh"
if [ -z "$TELEGRAM_BOT_TOKEN" ]; then echo "Telegram bot not set up; skipping."; exit 0; fi

call() {
  local method=$1
  shift
  curl -sS --fail-with-body --retry 3 "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/$method" "$@"
}

if ! me=$(call getMe); then
  echo "::error::Telegram refused the bot token. Copy it again from @BotFather into the TELEGRAM_BOT_TOKEN secret."
  exit 1
fi
username=$(jq -r .result.username <<<"$me")

call setWebhook \
  --data-urlencode "url=${SUPABASE_URL%/}/functions/v1/bots/telegram" \
  --data-urlencode "secret_token=${TELEGRAM_WEBHOOK_SECRET}" \
  --data-urlencode 'allowed_updates=["message"]' > /dev/null
echo "username=$username" >> "${GITHUB_OUTPUT:-/dev/null}"
echo "::notice::Telegram bot connected: https://t.me/$username"

# What people see before they press Start. Nice to have, so a failure here is only a warning.
{
  call setMyDescription --data-urlencode "description=Got a suspicious message? Forward it here, or paste a link, phone number or UPI ID. Trustek tells you in seconds if it looks like a scam. Built for India. Free. It never asks for an OTP, PIN or password." > /dev/null &&
  call setMyShortDescription --data-urlencode "short_description=Forward a suspicious message or link and find out if it's a scam. Built for India." > /dev/null &&
  call setMyCommands --data-urlencode 'commands=[{"command":"help","description":"How to use Trustek"}]' > /dev/null
} || echo "::warning::The bot works, but its description couldn't be set."

call getWebhookInfo | jq '.result | {pending_update_count, last_error_message}'
