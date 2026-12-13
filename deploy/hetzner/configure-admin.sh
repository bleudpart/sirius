#!/usr/bin/env bash
# Applique l'adresse administrateur venant du secret GitHub SIRIUS_ADMIN_EMAIL.
# L'adresse n'est jamais affichee. Quand elle change, ADMIN_PASSWORD est mis en
# commentaire pour ne pas remplacer le mot de passe du compte qui devient admin.
set -euo pipefail

ENV_FILE="${1:-/etc/sirius/sirius.env}"
EMAIL_FILE="${2:-}"

[[ -f "$ENV_FILE" && -n "$EMAIL_FILE" && -s "$EMAIL_FILE" ]] || exit 0

python3 - "$ENV_FILE" "$EMAIL_FILE" <<'PY'
import os
import re
import sys

path, email_path = sys.argv[1], sys.argv[2]
with open(email_path, encoding="utf-8") as fh:
    email = fh.read().strip().lower()
if len(email) > 254 or not re.fullmatch(r"[^@\s=#\"']+@[^@\s=#\"']+\.[^@\s=#\"']+", email):
    print("Adresse administrateur invalide : configuration inchangee.", file=sys.stderr)
    sys.exit(1)

with open(path, encoding="utf-8") as fh:
    lines = fh.read().splitlines()

current = None
admin_index = None
for index, line in enumerate(lines):
    name, sep, value = line.partition("=")
    if sep and name.strip() == "ADMIN_EMAIL" and admin_index is None:
        admin_index = index
        current = value.strip().strip('"').strip("'").lower()

if current == email:
    sys.exit(0)

print("==> Mise a jour de l'adresse administrateur")
if admin_index is None:
    lines.append(f"ADMIN_EMAIL={email}")
else:
    lines[admin_index] = f"ADMIN_EMAIL={email}"
lines = [f"#{line}" if line.partition("=")[0].strip() == "ADMIN_PASSWORD" else line for line in lines]

tmp = path + ".admin-tmp"
with open(tmp, "w", encoding="utf-8") as fh:
    fh.write("\n".join(lines) + "\n")
st = os.stat(path)
os.chmod(tmp, st.st_mode & 0o777)
if hasattr(os, "chown"):
    os.chown(tmp, st.st_uid, st.st_gid)
os.replace(tmp, path)
PY
