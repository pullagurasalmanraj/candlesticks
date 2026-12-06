
#!/usr/bin/env bash

set -euo pipefail
umask 077

python3 <<'PYTHON'
import subprocess
import tempfile
import secrets
import json

from dotenv import dotenv_values

vault = "kv-candlesticks-dev551"
config = dotenv_values(".env", interpolate=False)

mapping = {
    "UPSTOX_CLIENT_ID": "upstox-client-id",
    "UPSTOX_CLIENT_SECRET": "upstox-client-secret",
    "GOOGLE_CLIENT_ID": "google-client-id",
    "GOOGLE_CLIENT_SECRET": "google-client-secret",
}


existing = set(json.loads(subprocess.check_output([
    "az", "keyvault", "secret", "list",
    "--vault-name", vault,
    "--query", "[].name",
    "-o", "json"
])))

def upload(name, value):

    if name in existing:
        print(f"SKIPPED: {name} already exists")
        return

    if not value:
        print(f"SKIPPED: {name} has no value")
        return

    with tempfile.NamedTemporaryFile(mode="w") as file:
        file.write(value)
        file.flush()

        subprocess.run([
            "az", "keyvault", "secret", "set",
            "--vault-name", vault,
            "--name", name,
            "--file", file.name,
            "--output", "none"
        ], check=True)

    existing.add(name)
    print(f"CREATED: {name}")

for env_name, secret_name in mapping.items():
    upload(secret_name, config.get(env_name))

upload("postgres-password", secrets.token_hex(24))
upload("redis-password", secrets.token_hex(24))
upload("flask-secret-key", secrets.token_hex(32))

PYTHON
