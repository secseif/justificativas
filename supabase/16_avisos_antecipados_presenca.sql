-- =====================================================================
--  JUSTIFICATIVAS · 16 · AVISOS ANTECIPADOS, COMPARECIMENTO E PRESENÇA
--  1) Aviso antecipado: e-mail "PREVISTO" ao RH na aprovação e o
--     e-mail oficial só depois do dia/horário da ocorrência
--  2) "Vim trabalhar" (cancela o aviso) e horário real (com tolerância)
--  3) Retificação / cancelamento por e-mail quando o oficial já saiu
--  4) Onde a confirmação foi feita: quiosque cadastrado, dentro da
--     unidade (GPS) ou rede da empresa
--  Pode rodar de novo.
-- =====================================================================

-- ---------- Configurações da empresa ----------
alter table public.empresas add column if not exists email_previsto          boolean not null default false;
alter table public.empresas add column if not exists tolerancia_ajuste_min   int     not null default 10;
alter table public.empresas add column if not exists janela_confirmacao_min  int     not null default 30;
alter table public.empresas add column if not exists exigir_presenca         boolean not null default true;
alter table public.empresas add column if not exists cerca_lat               double precision;
alter table public.empresas add column if not exists cerca_lng               double precision;
alter table public.empresas add column if not exists cerca_raio_m            int     not null default 1500;
alter table public.empresas add column if not exists redes_empresa           text;

do $$ begin
  alter table public.empresas add constraint empresas_tolerancia_ck check (tolerancia_ajuste_min between 0 and 240);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.empresas add constraint empresas_janela_ck check (janela_confirmacao_min between 0 and 1440);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.empresas add constraint empresas_raio_ck check (cerca_raio_m between 50 and 20000);
exception when duplicate_object then null; end $$;

-- ---------- Justificativas ----------
alter table public.justificativas add column if not exists previsto_chegada      time;
alter table public.justificativas add column if not exists previsto_saida        time;
alter table public.justificativas add column if not exists previsto_retorno      time;
alter table public.justificativas add column if not exists email_liberar_em      timestamptz;  -- oficial não sai antes disso
alter table public.justificativas add column if not exists previsto_pendente     boolean not null default false;
alter table public.justificativas add column if not exists previsto_enviado_em   timestamptz;
alter table public.justificativas add column if not exists email_oficial_em      timestamptz;
alter table public.justificativas add column if not exists email_extra_pendente  text;         -- 'cancelamento' | 'retificacao'
alter table public.justificativas add column if not exists lembrete_em           timestamptz;
alter table public.justificativas add column if not exists lembrete_enviado      boolean not null default false;
alter table public.justificativas add column if not exists confirmacao           text;         -- 'confirmada' | 'ajustada' | 'compareceu' | 'nao_confirmada'
alter table public.justificativas add column if not exists confirmado_em         timestamptz;
alter table public.justificativas add column if not exists confirmado_por_desc   text;
alter table public.justificativas add column if not exists confirmacao_origem    jsonb;
alter table public.justificativas add column if not exists confirmado_fora       boolean not null default false;
alter table public.justificativas add column if not exists ajuste_horario        boolean not null default false;

do $$ begin
  alter table public.justificativas add constraint just_confirmacao_ck
    check (confirmacao is null or confirmacao in ('confirmada','ajustada','compareceu','nao_confirmada'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.justificativas add constraint just_email_extra_ck
    check (email_extra_pendente is null or email_extra_pendente in ('cancelamento','retificacao'));
exception when duplicate_object then null; end $$;

create index if not exists just_fila_idx on public.justificativas (empresa_id)
  where previsto_pendente or email_extra_pendente is not null or (email_agendado and not email_enviado);
create index if not exists just_lembrete_idx on public.justificativas (empresa_id, lembrete_em)
  where not lembrete_enviado and confirmacao is null;

-- Oficiais já enviados antes deste script: marca a data do envio
update public.justificativas set email_oficial_em = coalesce(decidido_em, criado_em)
 where email_enviado and email_oficial_em is null;

-- ---------- Quiosques cadastrados (aparelhos físicos da empresa) ----------
create table if not exists public.quiosques (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nome        text not null check (length(nome) between 2 and 80),
  chave_hash  text not null unique,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now(),
  ultimo_uso  timestamptz
);
create index if not exists quiosques_empresa_idx on public.quiosques (empresa_id);
alter table public.quiosques enable row level security;  -- só o servidor acessa
revoke all on public.quiosques from anon, authenticated;

-- ---------- Termo do colaborador (LGPD): informa a verificação de localização ----------
-- Troca a versão para que todos leiam e aceitem de novo no próximo acesso.
update public.empresas
   set termo_colaborador_texto = termo_colaborador_texto || ' Ao confirmar meu comparecimento ou meu horário real pelo celular, minha localização é verificada uma única vez, apenas para comprovar a presença na unidade; fica registrada só a distância até a unidade, nunca o endereço.',
       termo_colaborador_versao = case when termo_colaborador_versao ~ '^[0-9]+$'
                                       then (termo_colaborador_versao::int + 1)::text
                                       else termo_colaborador_versao || '.1' end
 where termo_colaborador_texto not ilike '%localização%';

-- Empresas novas já nascem com o termo atualizado
alter table public.empresas alter column termo_colaborador_texto set default
  'Declaro que as informações enviadas são verdadeiras. Estou ciente de que a empresa tratará meus dados '
  'pessoais (nome, crachá, setor, turno, horários, motivos e documentos anexados, que podem incluir dados de '
  'saúde) exclusivamente para gestão de jornada e cumprimento de obrigações trabalhistas, conforme a Lei '
  '13.709/2018 (LGPD). O acesso é restrito à minha liderança e ao RH, e os dados serão mantidos pelo prazo '
  'legal. Posso solicitar acesso, correção ou exclusão pelo próprio aplicativo.'
  ' Ao confirmar meu comparecimento ou meu horário real pelo celular, minha localização é verificada uma única vez, apenas para comprovar a presença na unidade; fica registrada só a distância até a unidade, nunca o endereço.';

-- Faz a API enxergar as colunas novas na hora
notify pgrst, 'reload schema';

select nome, email_previsto, tolerancia_ajuste_min, janela_confirmacao_min, exigir_presenca, cerca_raio_m
from public.empresas order by nome;
