#!/bin/bash
# Instala o banco do zero e roda os scripts incrementais genéricos DUAS vezes (tem que ser repetível).
# Uso: PGURL=postgres://postgres:postgres@localhost:5432/postgres bash scripts/ci/testar_sql.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGOPTIONS="-c client_min_messages=warning"
P="psql ${PGURL:?defina PGURL} -v ON_ERROR_STOP=1 -q -X"
echo "== stub do Supabase"; $P -f scripts/ci/supabase_stub.sql
echo "== instalar_tudo.sql"; $P -f supabase/instalar_tudo.sql >/dev/null
# scripts com dados de um cliente específico (Barralcool) ficam de fora
GENERICOS=$(ls supabase/[0-9][0-9]_*.sql | grep -Ev '/0[1-4]_|/06_|/07_|/09_|/11_' | sort)
for rodada in 1 2; do
  for f in $GENERICOS; do echo "== rodada $rodada: $f"; $P -f "$f" >/dev/null; done
done
V=$($P -At -c "select max(numero) from versoes_banco")
ESPERADA=$(grep -oP "VERSAO_BANCO_ESPERADA = \K\d+" lib/monitor.ts)
echo "versão do banco: $V (código espera $ESPERADA)"
test "$V" = "$ESPERADA"
echo "OK: scripts SQL instalam do zero e são repetíveis."
