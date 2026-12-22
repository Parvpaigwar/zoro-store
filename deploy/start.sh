#!/bin/bash
# Runs MongoDB and the API together; if either stops, the container stops and is restarted.
set -e
mkdir -p /data/db "$UPLOAD_DIR"
mongod --dbpath /data/db --bind_ip 127.0.0.1 --wiredTigerCacheSizeGB 0.25 --quiet --logpath /data/mongod.log &
mongo=$!
trap 'kill -TERM "$api" 2>/dev/null; wait "$api" 2>/dev/null; kill -TERM "$mongo" 2>/dev/null; wait "$mongo"; exit 0' TERM INT
cd /app/backend
node src/server.js &
api=$!
wait -n "$mongo" "$api" || true
kill -TERM "$api" "$mongo" 2>/dev/null || true
wait
exit 1
