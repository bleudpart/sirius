#!/usr/bin/env bash
# Configure HERMES Web : la cle est generee sur le serveur et jamais affichee.
# Une cle deja renseignee n'est jamais modifiee ; une ligne vide ou un exemple "<...>" est complete.
set -euo pipefail

ENV_FILE="${1:-/etc/sirius/sirius.env}"

[[ -f "$ENV_FILE" ]] || exit 0

python3 - "$ENV_FILE" <<'PY'
import os
import secrets
import sys

path = sys.argv[1]
with open(path, encoding="utf-8") as fh:
    lines = fh.read().splitlines()


def needs_value(value):
    value = value.strip().strip('"').strip("'")
    return not value or ("<" in value and ">" in value)


defaults = {
    "HERMES_API_URL": "http://127.0.0.1:8001/api/hermes/ask",
    "HERMES_TIMEOUT_SECONDS": "6.0",
    "HERMES_API_KEY": None,
}
found = {}
for index, line in enumerate(lines):
    name, sep, value = line.partition("=")
    if sep and name.strip() in defaults and name.strip() not in found:
        found[name.strip()] = (index, value)

key_line = found.get("HERMES_API_KEY")
if key_line and not needs_value(key_line[1]):
    sys.exit(0)

print("==> Configuration du support HERMES Web (cle generee sur le serveur)")
for name, default in defaults.items():
    value = default if default is not None else secrets.token_urlsafe(48)
    if name in found:
        index, current = found[name]
        if needs_value(current):
            lines[index] = f"{name}={value}"
    else:
        lines.append(f"{name}={value}")

tmp = path + ".hermes-tmp"
with open(tmp, "w", encoding="utf-8") as fh:
    fh.write("\n".join(lines) + "\n")
st = os.stat(path)
os.chmod(tmp, st.st_mode & 0o777)
if hasattr(os, "chown"):
    os.chown(tmp, st.st_uid, st.st_gid)
os.replace(tmp, path)
PY
