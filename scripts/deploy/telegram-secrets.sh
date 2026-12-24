# Sourced by the deploy. Tidies a pasted bot token and makes the webhook secret from it, so the token is
# the only thing to set up. Telegram sends the secret with every message; the bot refuses calls without it.
TELEGRAM_BOT_TOKEN=$(printf '%s' "${TELEGRAM_BOT_TOKEN:-}" | tr -d '[:space:]')
TELEGRAM_WEBHOOK_SECRET=""
if [ -n "$TELEGRAM_BOT_TOKEN" ]; then
  TELEGRAM_WEBHOOK_SECRET=$(printf 'trustek-webhook:%s' "$TELEGRAM_BOT_TOKEN" | sha256sum | cut -d' ' -f1)
  echo "::add-mask::$TELEGRAM_BOT_TOKEN"
  echo "::add-mask::$TELEGRAM_WEBHOOK_SECRET"
fi
