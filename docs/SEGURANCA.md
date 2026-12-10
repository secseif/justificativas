# Segurança, LGPD e operação

## Como os dados são protegidos

| Camada | Medida |
|---|---|
| Isolamento entre empresas | Toda tabela tem `empresa_id`. O RLS do Postgres impede leitura cruzada, mesmo com acesso direto à API. |
| Isolamento por área | Os gestores só leem setores/turnos atribuídos (ou delegados). A regra está no banco (`meus_escopos`) e é repetida no servidor. |
| Colaborador | Crachá + PIN (hash scrypt). Bloqueio de 15 min após 5 erros. Limite de tentativas por aparelho. Sessão assinada (HMAC) em cookie `HttpOnly`/`Secure`. |
| Gestão | Login do Supabase Auth, com senha de no mínimo 10 caracteres ou SSO. **Verificação em duas etapas obrigatória** para RH, diretoria e admin (configurável). O banco exige `aal2` desses perfis. |
| Desligamento | Desativar o gestor bloqueia o login na hora (*ban* no Auth) e corta a leitura no RLS. |
| Comprovantes | Bucket privado. Abertura só por link assinado de 2 min, gerado pelo servidor depois da checagem de permissão. **Cada abertura é auditada.** O líder só abre se a empresa permitir. |
| Auditoria | Tabela só de inclusão. Um *trigger* impede alterar ou apagar. Registra login, envio, decisão, extrato, abertura de comprovante, mudança de cadastro, uso da API e pedidos LGPD, com IP. |
| Integrações | Chaves de API com hash, permissões e limite de 600/min. Webhooks assinados (HMAC-SHA256). Detalhe de motivo de saúde nunca sai. |
| Web | HTTPS/HSTS, `X-Frame-Options: DENY`, `nosniff`, sem cache em `/api`, câmera liberada só para o próprio site (quiosque). |
| Segredos | Nunca no código. Só em variáveis da Vercel. A service role é usada apenas no servidor. |

## LGPD — como o sistema atende

- **Base legal:** obrigação legal e execução do contrato de trabalho. Dado de saúde: art. 11, II, "a" e "d" (ver `/privacidade`).
- **Transparência:** termo de ciência versionado para o colaborador e termo de confidencialidade para a gestão. Mudou a versão, todos aceitam de novo. O aceite fica na auditoria.
- **Necessidade:**
  - a data de nascimento só serve para o primeiro acesso;
  - integrações não recebem o texto de motivos de saúde;
  - quiosque não guarda sessão;
  - o service worker não guarda páginas com dados.
- **Direitos do titular** (aba "Meus dados"):
  - download de tudo que a empresa tem sobre a pessoa (JSON);
  - pedidos de correção e exclusão, com fila em *Administração → Solicitações LGPD* e prazo de 15 dias.
- **Retenção:** apagamento automático, diário, de justificativas, comprovantes e ex-colaboradores sem histórico depois de N anos (padrão 5, o prazo prescricional trabalhista). Auditoria idem.
- **Segurança (art. 46):** as medidas da tabela acima.
- **Operador × controlador:** se você vender o sistema, você é o **operador**. Assine o DPA (`docs/juridico/DPA-modelo.md`) com cada cliente.
- **Localização:** crie o projeto Supabase em **São Paulo (sa-east-1)**.

## Backups e continuidade

- **Supabase Pro:** backup diário automático (7 dias). Ative o **PITR** (recuperação para qualquer momento) no plano Pro/Team para ambiente corporativo.
- **Exportação independente:** um `pg_dump` semanal para um bucket seu (Actions do GitHub ou script agendado) cobre o risco de fornecedor.
- **Arquivos (comprovantes):** o Storage do Supabase é replicado. Para cópia fora do fornecedor, use `supabase storage cp` agendado.
- **Teste de restauração:** a cada trimestre, restaure num projeto separado e confira.

## Monitoramento

- **Disponibilidade:** aponte um monitor (UptimeRobot, Better Stack) para `GET /api/saude`. Ele retorna 200 com o banco OK e 503 se o banco cair.
- **Erros:** todos vão para os logs da Vercel. Com `ERRO_WEBHOOK_URL`, um resumo vai também para Slack, Teams ou Discord.
- **Tarefas agendadas:** acompanhe em *Vercel → Cron Jobs* (e em *Supabase → Cron*, se usar o 04).
- **Webhooks:** entregas com falha em *Administração → Integrações → Entregas*.

## Checklist antes de ir para produção

- [ ] Projeto Supabase na região São Paulo, plano Pro (backups) e PITR se possível
- [ ] Cadastro público desligado no Supabase Auth; TOTP habilitado
- [ ] `SESSAO_SEGREDO` e `CRON_SECRET` gerados com `openssl rand -base64 48`
- [ ] Domínio verificado na Resend; SPF/DKIM/DMARC configurados
- [ ] Nova chave da Resend (a que passou pelo chat foi substituída)
- [ ] `/privacidade` e `/termos` preenchidos e revisados pelo jurídico/DPO
- [ ] Termos LGPD do colaborador e da gestão revisados em *Configurações*
- [ ] Administrador com verificação em duas etapas ativa; pelo menos 2 administradores
- [ ] Monitor apontado para `/api/saude`
- [ ] Teste de ponta a ponta: colaborador envia → líder aprova → RH recebe e-mail
- [ ] Cópia de segurança semanal fora do Supabase agendada
