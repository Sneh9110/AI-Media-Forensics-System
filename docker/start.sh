#!/bin/sh
# Starts the forensics engine (port 8000, internal) and the Next.js server ($PORT, public).
set -e

cd /app/forensics-engine
uvicorn app:app --host 127.0.0.1 --port 8000 &
ENGINE_PID=$!

# wait for the engine (loading PyTorch + weights takes a few seconds)
for i in $(seq 1 60); do
  if curl -fs http://127.0.0.1:8000/health >/dev/null 2>&1; then break; fi
  sleep 1
done

cd /app/web
node server.js &
WEB_PID=$!

# exit if either process dies so the platform restarts the container
while kill -0 "$ENGINE_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do sleep 5; done
exit 1
