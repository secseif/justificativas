-- =====================================================================
--  JUSTIFICATIVAS · 04 · AGENDAMENTOS (OPCIONAL, RECOMENDADO)
--
--  A Vercel (plano gratuito) só roda tarefas agendadas 1x por dia.
--  Para o escalonamento de pendências rodar DE HORA EM HORA, use o
--  agendador do próprio Supabase:
--    1. Database > Extensions: ative "pg_cron" e "pg_net".
--    2. Troque [SEU-APP] e [CRON_SECRET] abaixo e rode.
-- =====================================================================

select cron.schedule(
  'justificativas-escalonar',
  '5 * * * *',   -- todo hora, no minuto 5
  $$
  select net.http_get(
    url     := 'https://[SEU-APP].vercel.app/api/cron/escalonar',
    headers := jsonb_build_object('Authorization', 'Bearer [CRON_SECRET]')
  );
  $$
);

-- Para remover:  select cron.unschedule('justificativas-escalonar');

-- ---------------------------------------------------------------------
-- Fila de e-mails e lembretes, a cada 15 minutos:
--   · aprovações feitas fora do horário administrativo;
--   · aviso antecipado: pergunta à gestão no dia ("ele veio?"), escalada
--     sem resposta, oficial depois da confirmação, CANCELADO e RETIFICAÇÃO;
--   · lembrete para o colaborador confirmar o horário real.
-- (Sem isto, saem quando alguém abre o app/painel ou às 07:05 pela
--  rotina diária da Vercel. RECOMENDADO para os avisos antecipados.)
-- ---------------------------------------------------------------------
select cron.schedule(
  'justificativas-emails',
  '*/15 * * * *',
  $$
  select net.http_get(
    url     := 'https://[SEU-APP].vercel.app/api/cron/emails',
    headers := jsonb_build_object('Authorization', 'Bearer [CRON_SECRET]')
  );
  $$
);
-- Para remover:  select cron.unschedule('justificativas-emails');
