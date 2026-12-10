# Testes de ponta a ponta

`e2e.mjs` executa **85 cenários reais** contra o sistema rodando com um Supabase de verdade:
- MFA obrigatória;
- cadastros e importação;
- primeiro acesso e PIN;
- cálculo de horas (inclusive turno da madrugada);
- prazos e duplicidade;
- visibilidade por setor/turno no banco;
- aprovação em 1 e 2 etapas;
- segregação de funções;
- substituição em férias;
- escalonamento;
- relatórios, alertas e extratos;
- bloqueio de PIN e cookie forjado;
- LGPD e auditoria imutável;
- API e webhooks;
- várias empresas e limite de plano;
- retenção.

## Como rodar
1. Crie um projeto Supabase **de teste**, rode os SQL `01`, `02` e `03` (admin `admin@acme.com`, empresa `acme`) e crie o login do admin com a senha `SenhaForte123!`.
2. Suba o app apontando para esse projeto (`npm run build && npm start -- -p 3100`), com:
   - `CRON_SECRET=cron-teste`
   - `SUPERADMIN_EMAILS=admin@acme.com`
3. Ajuste no topo de `e2e.mjs`:
   - `SB` (URL do projeto);
   - as chaves (`ANON`, `SERVICE`);
   - o acesso SQL (a função `sql` usa `psql`; troque pela connection string do projeto de teste).
4. `node testes/e2e.mjs`

> Nunca rode contra o ambiente de produção: o teste cria e apaga dados.
