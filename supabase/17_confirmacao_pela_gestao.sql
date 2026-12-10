-- =====================================================================
--  JUSTIFICATIVAS · 17 · AVISO ANTECIPADO CONFIRMADO PELA GESTÃO
--  · Sem e-mail "PREVISTO" para o RH (quem se organiza é o setor)
--  · No dia, 30 min depois do horário previsto, a gestão da área recebe
--    (Teams, e-mail e painel) a pergunta "ele veio trabalhar?"
--  · O e-mail oficial só vai para o RH quando alguém da gestão confirmar.
--    O que o colaborador declara a favor dele ("vim trabalhar", horário
--    real) fica registrado e aguarda a gestão; "confirmo a falta" vale.
--    Sem resposta no prazo de escalonamento, sobe para o nível acima.
--  Rode depois do 16. Pode rodar de novo.
-- =====================================================================
alter table public.justificativas add column if not exists pergunta_em        timestamptz;
alter table public.justificativas add column if not exists pergunta_enviada   boolean not null default false;
alter table public.justificativas add column if not exists pergunta_escalada  boolean not null default false;
-- O que o colaborador declarou no dia (só vale depois que a gestão confirmar)
alter table public.justificativas add column if not exists declaracao         text;
alter table public.justificativas add column if not exists declaracao_em      timestamptz;
alter table public.justificativas add column if not exists declaracao_horas   jsonb;
alter table public.justificativas add column if not exists declaracao_origem  jsonb;
do $$ begin
  alter table public.justificativas add constraint just_declaracao_ck check (declaracao is null or declaracao in ('compareceu','horario'));
exception when duplicate_object then null; end $$;

create index if not exists just_pergunta_idx on public.justificativas (empresa_id, pergunta_em)
  where status = 'aprovado' and confirmacao is null;

-- PREVISTO para o RH desligado; pergunta 30 min depois do horário previsto
alter table public.empresas alter column email_previsto set default false;
alter table public.empresas alter column janela_confirmacao_min set default 30;
update public.empresas set email_previsto = false;
update public.empresas set janela_confirmacao_min = 30 where janela_confirmacao_min = 120;

-- Avisos antecipados já aprovados e ainda esperando: passam a aguardar a gestão
update public.justificativas
   set pergunta_em = coalesce(email_liberar_em - interval '90 minutes', now()),
       email_liberar_em = null,
       email_agendado = false,
       previsto_pendente = false
 where status = 'aprovado' and modalidade = 'antecipada'
   and confirmacao is null and not email_enviado
   and email_agendado and email_liberar_em is not null;

notify pgrst, 'reload schema';

select count(*) filter (where pergunta_em is not null) as avisos_aguardando_gestao
from public.justificativas where status = 'aprovado' and modalidade = 'antecipada';
