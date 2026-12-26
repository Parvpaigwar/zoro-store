#!/bin/bash
# Starts the API for development on port 5000: installs what is missing, prepares the database, reloads on changes.
set -e
cd "$(dirname "$0")"
[ -x .venv/bin/python ] || python3 -m venv .venv
cmp -s requirements.txt .venv/installed.txt || { .venv/bin/pip install -q -r requirements.txt && cp requirements.txt .venv/installed.txt; }
if ! grep -qs '^DATABASE_URL=.' .env && [ -z "$DATABASE_URL" ]; then
  psql -d zoro_store -c '' >/dev/null 2>&1 || createdb zoro_store
fi
.venv/bin/python manage.py migrate -v 0
.venv/bin/python manage.py setup
exec .venv/bin/python manage.py runserver 5000
