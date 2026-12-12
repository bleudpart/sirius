#!/usr/bin/env bash
# Configure HERMES Web une seule fois : la cle est generee sur le serveur et jamais affichee.
# Une ligne HERMES_API_KEY deja presente (meme vide, pour desactiver) n'est jamais modifiee.
set -euo pipefail

ENV_FILE="${1:-/etc/sirius/sirius.env}"

if [[ ! -f "$ENV_FILE" ]] || grep -q '^HERMES_API_KEY=' "$ENV_FILE"; then
  exit 0
fi

echo "==> Configuration du support HERMES Web (cle generee sur le serveur)"
key="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
{
  [[ -z "$(tail -c 1 "$ENV_FILE")" ]] || echo
  grep -q '^HERMES_API_URL=' "$ENV_FILE" || echo "HERMES_API_URL=http://127.0.0.1:8001/api/hermes/ask"
  grep -q '^HERMES_TIMEOUT_SECONDS=' "$ENV_FILE" || echo "HERMES_TIMEOUT_SECONDS=6.0"
  printf 'HERMES_API_KEY=%s\n' "$key"
} >>"$ENV_FILE"
unset key
