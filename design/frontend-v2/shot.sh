#!/usr/bin/env bash
# Serve the mock locally, take the shots, and clean up. Idempotent.
set -euo pipefail
cd "$(dirname "$0")/../.."

PORT=5199
pnpm vite design/frontend-v2 --port "$PORT" --strictPort --host 127.0.0.1 >/tmp/graphver-mock-vite.log 2>&1 &
VITE_PID=$!
cleanup() { kill "$VITE_PID" 2>/dev/null || true; }
trap cleanup EXIT

for _ in $(seq 1 40); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/"; then break; fi
  sleep 0.25
done

node design/frontend-v2/shoot.mjs
node design/frontend-v2/measure.mjs
node design/frontend-v2/aspect.mjs
