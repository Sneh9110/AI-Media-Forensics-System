#!/bin/sh
# Starts the forensics engine (port 8000, internal) and the Next.js server ($PORT, public).
# Both start at once so the public port opens quickly; the site shows the engine as
# "starting" until the models have loaded (this can take a minute on small instances).

cd /app/forensics-engine
uvicorn app:app --host 127.0.0.1 --port 8000 --workers 1 &
ENGINE_PID=$!

cd /app/web
node server.js &
WEB_PID=$!

# exit if either process dies so the platform restarts the container
while kill -0 "$ENGINE_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do sleep 5; done
exit 1
