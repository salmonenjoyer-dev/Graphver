#!/usr/bin/env bash
# Serve the mock locally, take the shots, and clean up. Idempotent.
set -euo pipefail
cd "$(dirname "$0")/../.."

PORT=5199
pnpm vite design/frontend-v2 --port "$PORT" --strictPort --host 127.0.0.1 >/tmp/graphver-mock-vite.log 2>&1 &
VITE_PID=$!
cleanup() { kill "$VITE_PID" 2>/dev/null || true; }
trap cleanup EXIT

ready=0
for _ in $(seq 1 40); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/"; then ready=1; break; fi
  if ! kill -0 "$VITE_PID" 2>/dev/null; then
    echo "vite exited before the mock was ready" >&2
    exit 1
  fi
  sleep 0.25
done
if [ "$ready" -ne 1 ]; then
  echo "mock server did not become ready on port $PORT" >&2
  exit 1
fi

node design/frontend-v2/shoot.mjs
