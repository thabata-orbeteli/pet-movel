#!/usr/bin/env bash
# Teste de ida e volta do backup (T80): sobe um Postgres temporário com o imitador do Supabase, aplica migrations e
# seed, põe dados de amostra, faz o backup cifrado com scripts/backup.py, abre com a chave privada, restaura num
# banco novo (logins primeiro, depois public e priv) e confere linhas e permissões.
# Uso: scripts/banco_local/testar_restauracao.sh   (precisa de postgres 15+ e de scripts/requirements.txt)
set -euo pipefail
raiz="$(cd "$(dirname "$0")/../.." && pwd)"
bin="$(pg_config --bindir)"
dir="$(mktemp -d)"
porta="${PORTA:-54397}"
trap '"$bin/pg_ctl" -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
if [ "$(id -u)" = 0 ]; then chown -R postgres "$dir"; como="runuser -u postgres --"; else como=""; fi
$como "$bin/initdb" -D "$dir/data" -U postgres -A trust >/dev/null
$como "$bin/pg_ctl" -D "$dir/data" -o "-p $porta -k $dir -c listen_addresses=''" -l "$dir/log" start >/dev/null
export PGHOST="$dir" PGPORT="$porta" PGUSER=postgres
q() { psql -v ON_ERROR_STOP=1 -q -X "$@"; }

# ---------------------------------------------------------------- origem
q -d postgres -f "$raiz/scripts/banco_local/shim_supabase.sql" >/dev/null
for m in "$raiz"/supabase/migrations/*.sql; do q -d postgres -f "$m" >/dev/null 2>&1; done
q -d postgres -f "$raiz/supabase/seed.sql" >/dev/null
q -d postgres <<'SQL' >/dev/null
insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into cliente (empresa_id, nome, cep)
select '00000000-0000-0000-0000-000000000001', 'Cliente ' || n, '09010000' from generate_series(1, 25) n;
SQL

# ---------------------------------------------------------------- backup e abertura
trabalho="$dir/trabalho"; mkdir -p "$trabalho"
python3 - "$raiz" "$trabalho" "postgresql://postgres@/postgres?host=$dir&port=$porta" <<'PY'
import io, sys, zipfile
sys.path.insert(0, sys.argv[1] + "/scripts")
import backup
privada, publica = backup.gerar_chaves()
backup.copiar(sys.argv[2] + "/b.pmb", {"SUPABASE_DB_URL": sys.argv[3], "BACKUP_CHAVE_PUBLICA": publica.decode()})
zipfile.ZipFile(io.BytesIO(backup.decifrar(open(sys.argv[2] + "/b.pmb", "rb").read(), privada))).extractall(sys.argv[2])
PY

# ---------------------------------------------------------------- destino: projeto "novo" (só o que o Supabase traz)
q -d postgres -c "create database destino" >/dev/null
q -d destino -f "$raiz/scripts/banco_local/shim_supabase.sql" >/dev/null 2>&1
pg_restore -d destino --no-owner "$trabalho/auth.dump"
q -d destino -f "$raiz/scripts/preparar_restauracao.sql" >/dev/null
erros="$(pg_restore -d destino --no-owner "$trabalho/esquema.dump" 2>&1 || true)"
# o único erro esperado: o esquema public já existe no projeto novo
inesperados="$(printf '%s\n' "$erros" | grep -i 'error' | grep -v 'schema "public" already exists' | grep -v 'errors ignored on restore' || true)"
if [ -n "$inesperados" ]; then echo "Erros inesperados na restauração:"; echo "$inesperados"; exit 1; fi
q -d destino -f "$raiz/scripts/restaurar_extras.sql" >/dev/null 2>&1

# ---------------------------------------------------------------- conferência
contar() {
  q -d "$1" -At -c "select (select count(*) from public.cliente) || ' ' || (select count(*) from public.servico) || ' ' ||
    (select count(*) from public.usuario) || ' ' || (select count(*) from auth.users) || ' | ' ||
    (select count(*) from information_schema.role_table_grants where grantee in ('anon', 'authenticated') and table_schema = 'public') || ' ' ||
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')) || ' ' ||
    (select count(*) from pg_policies where schemaname = 'public') || ' ' ||
    (select count(*) from information_schema.column_privileges where grantee = 'authenticated' and table_schema = 'public') || ' ' ||
    has_schema_privilege('authenticated', 'priv', 'usage')"
}
a="$(contar postgres)"; b="$(contar destino)"
echo "origem : $a  (clientes serviços usuários logins | grants anon/authenticated, funções de anon, políticas, colunas, uso do priv)"
echo "destino: $b"
if [ "$a" != "$b" ]; then echo "FALHOU: a restauração não devolveu o mesmo banco"; exit 1; fi
q -d destino -At -c "set role authenticated; select count(*) from public.cliente" >/dev/null
echo "OK: backup cifrado, aberto e restaurado com as mesmas linhas e permissões"
