# Teste de carga

Feito em banco local com as mesmas regras de acesso (RLS) do Supabase.

**Volume:** 10 empresas × 1.000 colaboradores × 100 gestores × 5 anos = **600 mil justificativas**, 568 mil etapas de aprovação e 1,2 milhão de linhas de auditoria.

| Tela / rotina | Perfil | p50 | p95 |
|---|---|---|---|
| Pendentes (tela inicial) | líder | 9 ms | 15 ms |
| Pendentes (tela inicial) | RH (empresa toda) | 12 ms | 15 ms |
| Histórico · 30 dias | líder / RH | 15 / 10 ms | 18 / 11 ms |
| Histórico · 12 meses, página 10 | líder / RH | 36 / 18 ms | 40 / 20 ms |
| Relatório agregado · 12 meses | RH | 104 ms | 138 ms |
| Visão geral · 12 meses | RH | 42 ms | 47 ms |
| Alertas de recorrência | RH | 113 ms | 133 ms |
| API do painel | todos | 31–46 ms | até 56 ms |
| **Pico: 50 gestores abrindo Pendentes ao mesmo tempo** | líderes | 189 ms | 279 ms, 0 falhas |
| Fila de 15 min (10 empresas grandes) | rotina | 216 ms | — |
| Rotina diária (13 empresas) | rotina | 0,65 s | — |
| Aprovação em lote | supervisor | ~60 ms por justificativa (100 ≈ 6 s) | — |
| Verificação de saúde | sistema | 21 ms | 30 ms (era 390 ms; ganhou 2 índices) |

Todas as metas foram atingidas (p95 abaixo de 0,8 s nas telas e 2 s nos relatórios).

**Observações:** os tempos são do banco local; no Supabase somam-se ~50–150 ms de rede. Uma empresa de 1.000 pessoas com 5 anos de histórico ocupa cerca de 30–50 MB no banco. O plano gratuito do Supabase (500 MB, pausa após 1 semana sem uso e sem backup diário) serve para piloto; para vender, use o plano Pro (8 GB, backups diários). Os comprovantes (fotos/PDF) ficam no Storage e não pesam no banco.

## Como repetir (só em banco de teste)

```bash
psql "$PGURL" -v empresas=10 -f scripts/carga/gerar.sql
SUPABASE_URL=... ANON=... SERVICE=... APP=http://localhost:3000 CRON_SECRET=... npm run carga:medir
# remover depois:
psql "$PGURL" -c "select excluir_dados_empresa(id) from empresas where slug like 'carga-%'"
```
