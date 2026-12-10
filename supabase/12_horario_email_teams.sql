-- =====================================================================
--  JUSTIFICATIVAS · 12 · E-MAIL EM HORÁRIO ADMINISTRATIVO + TEAMS DA EMPRESA
--  O e-mail oficial da justificativa aprovada só sai dentro do horário
--  administrativo. Fora dele, fica agendado e sai no início do próximo expediente.
--  Rode uma vez (pode rodar de novo).
-- =====================================================================
alter table public.empresas add column if not exists email_horario_inicio time not null default '07:00';
alter table public.empresas add column if not exists email_horario_fim    time not null default '17:00';
alter table public.empresas add column if not exists email_dias           int[] not null default '{1,2,3,4,5}';  -- 1=seg … 7=dom
alter table public.empresas add column if not exists teams_webhook_url    text;  -- canal geral (o do setor tem prioridade)

alter table public.justificativas add column if not exists email_agendado boolean not null default false;
create index if not exists just_email_agendado_idx on public.justificativas (empresa_id) where email_agendado and not email_enviado;
