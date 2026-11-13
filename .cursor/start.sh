#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if python3 - <<'PY'
import socket
for family, addr in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
    sock = socket.socket(family, socket.SOCK_STREAM)
    sock.settimeout(0.5)
    try:
        sock.connect((addr, 43123))
        raise SystemExit(0)
    except OSError:
        pass
    finally:
        sock.close()
raise SystemExit(1)
PY
then
  echo "Customer notes is already listening on port 43123"
  exit 0
fi

exec npm run dev
