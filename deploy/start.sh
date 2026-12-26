#!/bin/bash
# Runs PostgreSQL and the API together; if either stops, the container stops and is restarted.
# With DATABASE_URL set (for example Supabase), only the API runs.
set -e
if [ "$(id -u)" = 0 ]; then
  mkdir -p /data/postgres "$UPLOAD_DIR" /run/zoro
  chown zoro /data/postgres "$UPLOAD_DIR" /run/zoro
  chmod 700 /data/postgres /run/zoro
  exec setpriv --reuid=zoro --regid=zoro --clear-groups "$0"
fi

if [ -z "$DATABASE_URL" ]; then
  bin=${PG_BIN:-/usr/lib/postgresql/15/bin} data=${PG_DATA:-/data/postgres} socket=${PG_SOCKET:-/run/zoro}
  [ -f "$data/PG_VERSION" ] || "$bin/initdb" -D "$data" -U zoro -A trust -E UTF8 --locale=C >/dev/null
  # No network access: only this container can connect, through the private socket folder.
  "$bin/postgres" -D "$data" -k "$socket" -c listen_addresses= -c shared_buffers=48MB -c max_connections=25 &
  db=$!
  until "$bin/pg_isready" -q -h "$socket" -U zoro -d postgres; do kill -0 "$db"; sleep 0.2; done
  "$bin/psql" -h "$socket" -U zoro -d zoro_store -c '' 2>/dev/null || "$bin/createdb" -h "$socket" -U zoro zoro_store
  export DATABASE_URL="postgres://zoro@${socket//\//%2F}/zoro_store"
fi

cd "${APP_DIR:-/app/backend}"
python -W ignore manage.py migrate -v 0
python -W ignore manage.py setup
gunicorn config.wsgi --bind "0.0.0.0:$PORT" --workers 1 --threads 8 --timeout 60 --graceful-timeout 15 --access-logfile - &
api=$!

stop() {
  kill -TERM "$api" 2>/dev/null || true
  wait "$api" 2>/dev/null || true
  [ -z "$db" ] || { kill -INT "$db" 2>/dev/null || true; wait "$db" 2>/dev/null || true; }
}
trap 'stop; exit 0' TERM INT
wait -n $api $db || true
stop
exit 1
