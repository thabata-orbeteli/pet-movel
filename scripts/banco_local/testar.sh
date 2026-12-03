#!/usr/bin/env bash
# Sobe um Postgres temporário (sem Docker), aplica shim + migrations + seed e roda os testes pgTAP.
# Uso: scripts/banco_local/testar.sh            (precisa de postgres 15+ e pg_prove / postgresql-*-pgtap)
# No GitHub Actions os testes rodam no Supabase de verdade (npx supabase test db).
set -euo pipefail
raiz="$(cd "$(dirname "$0")/../.." && pwd)"
bin="$(pg_config --bindir)"
dir="$(mktemp -d)"
porta="${PORTA:-54399}"
trap '"$bin/pg_ctl" -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT

if [ "$(id -u)" = 0 ]; then
  chown -R postgres "$dir"; como="runuser -u postgres --"
else
  como=""
fi
$como "$bin/initdb" -D "$dir/data" -U postgres -A trust >/dev/null
$como "$bin/pg_ctl" -D "$dir/data" -o "-p $porta -k $dir -c listen_addresses=''" -l "$dir/log" start >/dev/null

export PGHOST="$dir" PGPORT="$porta" PGUSER=postgres PGDATABASE=postgres
psql_q() { psql -v ON_ERROR_STOP=1 -q -X "$@"; }

psql_q -f "$raiz/scripts/banco_local/shim_supabase.sql" >/dev/null
for m in "$raiz"/supabase/migrations/*.sql; do
  echo "migration: $(basename "$m")"
  psql_q -f "$m" >/dev/null
done
echo "seed"
psql_q -f "$raiz/supabase/seed.sql" >/dev/null

pg_prove --ext .sql -r "$raiz/supabase/tests"
