-- =====================================================================
--  SISTEMA DE JUSTIFICATIVAS — INSTALAÇÃO COMPLETA (arquivo único)
--
--  COMO USAR
--   1. Supabase > SQL Editor > New query
--   2. Role até o FINAL deste arquivo e troque os dados da empresa e do
--      administrador (bloco "EDITE AQUI").
--   3. Cole tudo e clique em RUN.
--   4. Authentication > Users > Add user > Create new user: crie o login do
--      administrador com o MESMO e-mail do passo 2 (marque Auto Confirm).
--
--  Pode rodar de novo sem problema (não apaga nem duplica nada).
--  Cria: tabelas, índices, segurança por setor (RLS), funções de relatório,
--  auditoria imutável, bucket privado de comprovantes, tempo real e a
--  primeira empresa com o administrador.
-- =====================================================================


-- (usa apenas funções nativas do Postgres; nenhuma extensão extra é necessária)

-- ---------------------------------------------------------------------
-- Empresas (cada cliente do sistema). Tudo abaixo pertence a uma empresa.
-- ---------------------------------------------------------------------
create table if not exists public.empresas (
  id                        uuid primary key default gen_random_uuid(),
  nome                      text not null,
  slug                      text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  dominio                   text unique,                       -- ex.: justificativas.suaempresa.com.br
  logo_url                  text,
  cor_primaria              text not null default '#0E5E55' check (cor_primaria ~ '^#[0-9A-Fa-f]{6}$'),
  plano                     text not null default 'padrao',
  limite_colaboradores      int,                               -- null = sem limite
  fuso                      text not null default 'America/Cuiaba',
  email_destino_padrao      text,                              -- RH/DP quando o setor não tiver o seu
  prazo_retroativo_horas    int  not null default 48,          -- até quando dá para justificar depois
  escalonamento_horas       int  not null default 24,          -- pendente parado sobe de nível
  recorrencia_qtd           int  not null default 3,           -- alerta: N ocorrências...
  recorrencia_dias          int  not null default 30,          -- ...em X dias
  retencao_anos             int  not null default 5,           -- LGPD: apaga depois disso
  custo_hora                numeric(10,2) not null default 0,  -- custo médio da hora (visão diretoria)
  exigir_mfa_gestao         boolean not null default true,     -- RH, diretoria e admin com 2 etapas
  lider_ve_anexos           boolean not null default false,    -- atestados: líder pode abrir?
  exportacao_mensal         boolean not null default true,     -- extrato do mês por e-mail no dia 1
  termo_colaborador_versao  text not null default '1',
  termo_colaborador_texto   text not null default
    'Declaro que as informações enviadas são verdadeiras. Estou ciente de que a empresa tratará meus dados '
    'pessoais (nome, crachá, setor, turno, horários, motivos e documentos anexados, que podem incluir dados de '
    'saúde) exclusivamente para gestão de jornada e cumprimento de obrigações trabalhistas, conforme a Lei '
    '13.709/2018 (LGPD). O acesso é restrito à minha liderança e ao RH, e os dados serão mantidos pelo prazo '
    'legal. Posso solicitar acesso, correção ou exclusão pelo próprio aplicativo.'
    ' Ao confirmar meu comparecimento ou meu horário real pelo celular, minha localização é verificada uma única vez, apenas para comprovar a presença na unidade; fica registrada só a distância até a unidade, nunca o endereço.',
  termo_gestor_versao       text not null default '1',
  termo_gestor_texto        text not null default
    'Comprometo-me a manter sigilo sobre as informações dos colaboradores acessadas neste sistema, em especial '
    'dados de saúde e atestados, utilizando-as apenas para fins de gestão de jornada, conforme a LGPD e as '
    'políticas internas da empresa. Estou ciente de que meus acessos são registrados.',
  ativo                     boolean not null default true,
  criado_em                 timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Setores e turnos
-- ---------------------------------------------------------------------
create table if not exists public.setores (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresas(id) on delete cascade,
  nome               text not null,
  email_destino      text,               -- e-mail da justificativa aprovada deste setor
  teams_webhook_url  text,               -- canal do Teams que recebe avisos
  ativo              boolean not null default true,
  criado_em          timestamptz not null default now(),
  unique (empresa_id, nome)
);

create table if not exists public.turnos (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  nome           text not null,
  inicio         time,
  fim            time,
  intervalo_min  int not null default 60,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  unique (empresa_id, nome)
);

-- ---------------------------------------------------------------------
-- Colaboradores (identificação por crachá + PIN)
-- ---------------------------------------------------------------------
create table if not exists public.colaboradores (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresas(id) on delete cascade,
  nome               text not null,
  cracha             text not null,
  matricula          text,
  setor_id           uuid not null references public.setores(id),
  turno_id           uuid not null references public.turnos(id),
  email              text,
  telefone           text,                -- formato internacional: 5565999999999
  data_nascimento    date,                -- usado no primeiro acesso
  pin_hash           text,
  pin_tentativas     int not null default 0,
  pin_bloqueado_ate  timestamptz,
  pin_reset_cod_hash text,
  pin_reset_expira   timestamptz,
  pin_reset_tentativas int not null default 0,
  termo_versao       text,
  termo_aceito_em    timestamptz,
  ativo              boolean not null default true,
  desligado_em       date,
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  unique (empresa_id, cracha)
);
create index if not exists colab_setor_idx on public.colaboradores (empresa_id, setor_id, turno_id) where ativo;

-- ---------------------------------------------------------------------
-- Gestão
--   cargo: lider | analista | supervisor | coordenador | rh | diretoria | admin
--   Escopo = quais setores (e opcionalmente turnos) a pessoa enxerga.
--   rh / diretoria / admin SEM escopo = empresa inteira.
-- ---------------------------------------------------------------------
create table if not exists public.gestores (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  user_id          uuid,                 -- login no Supabase Auth
  nome             text not null,
  email            text not null,
  telefone         text,
  cargo            text not null check (cargo in
                     ('lider','analista','coordenador','supervisor','gerente','diretoria','rh','admin')),
  notif_email      boolean not null default true,
  notif_push       boolean not null default true,
  notif_whatsapp   boolean not null default false,
  termo_versao     text,
  termo_aceito_em  timestamptz,
  ativo            boolean not null default true,
  senha_provisoria boolean not null default false,
  criado_em        timestamptz not null default now()
);
create unique index if not exists gestores_email_uidx on public.gestores (lower(email));

create table if not exists public.gestor_escopos (
  id          uuid primary key default gen_random_uuid(),
  gestor_id   uuid not null references public.gestores(id) on delete cascade,
  setor_id    uuid not null references public.setores(id) on delete cascade,
  turno_id    uuid references public.turnos(id) on delete cascade,   -- null = setor inteiro
  unique (gestor_id, setor_id, turno_id)
);

-- Substituto durante férias/ausência
create table if not exists public.delegacoes (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  gestor_id      uuid not null references public.gestores(id) on delete cascade,
  substituto_id  uuid not null references public.gestores(id) on delete cascade,
  inicio         date not null,
  fim            date not null,
  motivo         text,
  criado_em      timestamptz not null default now(),
  check (fim >= inicio),
  check (gestor_id <> substituto_id)
);

-- ---------------------------------------------------------------------
-- Motivos (categorias) — configuráveis por empresa
-- ---------------------------------------------------------------------
create table if not exists public.motivos (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  nome         text not null,
  sensivel     boolean not null default false,   -- dado de saúde (LGPD art. 11)
  exige_anexo  boolean not null default false,   -- pede comprovante/atestado
  ordem        int not null default 0,
  ativo        boolean not null default true,
  unique (empresa_id, nome)
);

-- ---------------------------------------------------------------------
-- Regras de aprovação (a mais específica vence)
-- ---------------------------------------------------------------------
create table if not exists public.regras_aprovacao (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  nome           text not null,
  setor_id       uuid references public.setores(id) on delete cascade,  -- null = todos
  tipo           text,                                                  -- null = todos
  acima_minutos  int,                                                   -- null = qualquer duração
  cargos_nivel1  text[] not null default array['lider','analista','coordenador','supervisor','gerente','diretoria'],
  cargos_nivel2  text[],                                                -- null = só 1 nível
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Justificativas
-- ---------------------------------------------------------------------
create table if not exists public.justificativas (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null references public.empresas(id) on delete cascade,
  colaborador_id         uuid not null references public.colaboradores(id) on delete cascade,
  setor_id               uuid not null references public.setores(id),
  turno_id               uuid not null references public.turnos(id),
  turno_nome             text not null,
  colaborador_nome       text not null,           -- cópia para o histórico
  colaborador_cracha     text not null,
  data                   date not null,
  tipo                   text not null check (tipo in
                           ('saida_antecipada','chegada_atrasada','chegada_adiantada','falta','intervalo')),
  hora_chegada           time,
  hora_saida             time,
  hora_retorno           time,
  minutos                int,                     -- tempo fora da jornada (calculado pelo turno)
  categoria              text not null,
  motivo                 text not null default '',
  motivo_sensivel        boolean not null default false,   -- dado de saúde
  exige_anexo            boolean not null default false,
  modalidade             text not null check (modalidade in ('antecipada','retroativa')),
  canal                  text not null default 'web' check (canal in ('web','quiosque','api')),
  lembrete_colab_em      timestamptz,
  status                 text not null default 'pendente'
                           check (status in ('pendente','aprovado','recusado','cancelado')),
  nivel_atual            int not null default 1,
  niveis_exigidos        int not null default 1 check (niveis_exigidos in (1,2)),
  cargos_nivel1          text[] not null,
  cargos_nivel2          text[],
  regra_id               uuid references public.regras_aprovacao(id) on delete set null,
  motivo_recusa          text,
  decidido_por           uuid references public.gestores(id) on delete set null,
  decidido_em            timestamptz,
  email_enviado          boolean not null default false,
  escalado_em            timestamptz,
  recorrente             boolean not null default false,
  sincronizado_ponto_em  timestamptz,
  criado_em              timestamptz not null default now()
);
create index if not exists just_empresa_data_idx on public.justificativas (empresa_id, data desc);
create index if not exists just_setor_data_idx   on public.justificativas (setor_id, data desc);
create index if not exists just_pend_idx         on public.justificativas (empresa_id, status, criado_em) where status = 'pendente';
create index if not exists just_colab_idx        on public.justificativas (colaborador_id, data desc);
create index if not exists just_sync_idx         on public.justificativas (empresa_id, status, sincronizado_ponto_em);

-- Cada decisão (nível 1, nível 2)
create table if not exists public.aprovacoes (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  justificativa_id  uuid not null references public.justificativas(id) on delete cascade,
  gestor_id         uuid references public.gestores(id) on delete set null,
  em_nome_de        uuid references public.gestores(id) on delete set null,   -- delegação
  nivel             int not null,
  decisao           text not null check (decisao in ('aprovado','recusado')),
  comentario        text,
  criado_em         timestamptz not null default now()
);
create index if not exists aprov_just_idx on public.aprovacoes (justificativa_id);

-- Atestados / comprovantes (arquivos no Storage, bucket privado "anexos")
create table if not exists public.anexos (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  justificativa_id  uuid not null references public.justificativas(id) on delete cascade,
  caminho           text not null unique,
  nome_original     text not null,
  tipo_mime         text not null,
  tamanho           int not null,
  conferido         boolean not null default false,
  conferido_por     uuid references public.gestores(id) on delete set null,
  conferido_em      timestamptz,
  enviado_em        timestamptz not null default now()
);
create index if not exists anexos_just_idx on public.anexos (justificativa_id);

-- ---------------------------------------------------------------------
-- Notificações push (celular/navegador dos gestores)
-- ---------------------------------------------------------------------
create table if not exists public.push_inscricoes (
  id             uuid primary key default gen_random_uuid(),
  gestor_id      uuid references public.gestores(id) on delete cascade,
  colaborador_id uuid references public.colaboradores(id) on delete cascade,
  endpoint       text not null unique,
  p256dh         text not null,
  auth           text not null,
  criado_em      timestamptz not null default now(),
  check ((gestor_id is not null) <> (colaborador_id is not null))
);
create index if not exists push_colab_idx on public.push_inscricoes (colaborador_id);

-- ---------------------------------------------------------------------
-- Auditoria (somente inclusão — não pode ser alterada)
-- ---------------------------------------------------------------------
create table if not exists public.auditoria (
  id           bigserial primary key,
  empresa_id   uuid references public.empresas(id) on delete cascade,
  ator_tipo    text not null check (ator_tipo in ('gestor','colaborador','sistema','api','plataforma')),
  ator_id      uuid,
  ator_nome    text,
  acao         text not null,
  entidade     text,
  entidade_id  text,
  detalhes     jsonb,
  ip           text,
  user_agent   text,
  criado_em    timestamptz not null default now()
);
create index if not exists auditoria_empresa_idx on public.auditoria (empresa_id, criado_em desc);

-- ---------------------------------------------------------------------
-- Integrações
-- ---------------------------------------------------------------------
create table if not exists public.webhooks (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nome        text not null,
  url         text not null check (url ~ '^https://'),
  eventos     text[] not null default array['justificativa.criada','justificativa.aprovada','justificativa.recusada'],
  segredo     text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);

create table if not exists public.webhook_entregas (
  id                 bigserial primary key,
  webhook_id         uuid not null references public.webhooks(id) on delete cascade,
  evento             text not null,
  payload            jsonb not null,
  status_http        int,
  tentativas         int not null default 0,
  proxima_tentativa  timestamptz,
  entregue_em        timestamptz,
  erro               text,
  criado_em          timestamptz not null default now()
);
create index if not exists wh_pend_idx on public.webhook_entregas (proxima_tentativa) where entregue_em is null;

create table if not exists public.api_chaves (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  nome         text not null,
  prefixo      text not null unique,
  hash         text not null,
  escopos      text[] not null default array['leitura'],   -- leitura | cadastro | ponto
  ultimo_uso   timestamptz,
  revogada_em  timestamptz,
  criado_em    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- LGPD — pedidos do titular
-- ---------------------------------------------------------------------
create table if not exists public.solicitacoes_lgpd (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  colaborador_id  uuid references public.colaboradores(id) on delete set null,
  colaborador_nome text,
  tipo            text not null check (tipo in ('acesso','correcao','exclusao','outro')),
  descricao       text not null,
  status          text not null default 'aberta' check (status in ('aberta','concluida','recusada')),
  resposta        text,
  respondido_por  uuid references public.gestores(id) on delete set null,
  criado_em       timestamptz not null default now(),
  respondido_em   timestamptz
);

-- ---------------------------------------------------------------------
-- Infra: limite de tentativas e envios agendados (evita duplicidade)
-- ---------------------------------------------------------------------
create table if not exists public.limites (
  chave      text primary key,
  contador   int not null,
  expira_em  timestamptz not null
);

create table if not exists public.envios_agendados (
  chave      text primary key,
  enviado_em timestamptz not null default now()
);

-- atualizado_em automático
create or replace function public.tocar_atualizado() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists colab_atualizado on public.colaboradores;
create trigger colab_atualizado before update on public.colaboradores
  for each row execute function public.tocar_atualizado();

-- Auditoria imutável (só a rotina de retenção pode apagar)
create or replace function public.auditoria_imutavel() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and current_setting('app.purga', true) = 'on' then return old; end if;
  raise exception 'Registros de auditoria não podem ser alterados ou apagados.';
end $$;
drop trigger if exists auditoria_protegida on public.auditoria;
create trigger auditoria_protegida before update or delete on public.auditoria
  for each row execute function public.auditoria_imutavel();

-- Bucket privado dos anexos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anexos', 'anexos', false, 8388608,
        array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do nothing;


-- =====================================================================
--  JUSTIFICATIVAS · 02 · SEGURANÇA (RLS), RELATÓRIOS E ROTINAS
--  Pode rodar de novo sempre que atualizar o sistema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Quem é o gestor logado?  (null se inativo, empresa inativa, ou se o
-- cargo exige verificação em duas etapas e o login não passou por ela)
-- ---------------------------------------------------------------------
-- (reexecução segura: remove versões anteriores que mudaram de formato no 05)
drop policy if exists sel on public.colaboradores;
drop policy if exists sel on public.justificativas;
drop function if exists public.meus_setores_completos();
drop function if exists public.minhas_chaves_turno();
drop function if exists public.minhas_chaves();
drop function if exists public.meus_escopos();
drop function if exists public.alertas_recorrencia();
drop function if exists public.rel_agregado(date,date,uuid,uuid,text,uuid,text,uuid);

create or replace function public.minha_empresa()
returns uuid language sql stable security definer set search_path = public as $$
  select g.empresa_id
  from gestores g join empresas e on e.id = g.empresa_id
  where g.ativo and e.ativo
    and lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and (
      not (g.cargo in ('rh','diretoria','admin') and e.exigir_mfa_gestao)
      or coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    )
  limit 1
$$;

create or replace function public.meu_cargo()
returns text language sql stable security definer set search_path = public as $$
  select g.cargo from gestores g
  where g.ativo and g.empresa_id = public.minha_empresa()
    and lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;

-- Setores/turnos que o gestor enxerga (inclui quem delegou para ele hoje)
create or replace function public.meus_escopos()
returns table (setor_id uuid, turno_id uuid)
language sql stable security definer set search_path = public as $$
  with eu as (
    select g.id, g.empresa_id from gestores g
    where g.ativo and g.empresa_id = public.minha_empresa()
      and lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    limit 1
  ),
  ids as (
    select id from eu
    union
    select d.gestor_id from delegacoes d join eu on d.substituto_id = eu.id
    join gestores dg on dg.id = d.gestor_id and dg.ativo
    where current_date between d.inicio and d.fim
  ),
  amplo as (
    select 1 from gestores g
    where g.id in (select id from ids)
      and g.cargo in ('rh','diretoria','admin')
      and not exists (select 1 from gestor_escopos x where x.gestor_id = g.id)
  )
  select s.id, null::uuid from setores s
  where s.empresa_id = (select empresa_id from eu) and exists (select 1 from amplo)
  union
  select x.setor_id, x.turno_id from gestor_escopos x where x.gestor_id in (select id from ids)
$$;

create or replace function public.meus_setores_completos()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct setor_id), '{}') from public.meus_escopos() where turno_id is null
$$;

create or replace function public.minhas_chaves_turno()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct setor_id::text || ':' || turno_id::text), '{}')
  from public.meus_escopos() where turno_id is not null
$$;

-- ---------------------------------------------------------------------
-- RLS — leitura direta pelo painel. Toda escrita passa pelo servidor.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['empresas','setores','turnos','colaboradores','gestores','gestor_escopos',
    'delegacoes','motivos','regras_aprovacao','justificativas','aprovacoes','anexos','push_inscricoes',
    'auditoria','webhooks','webhook_entregas','api_chaves','solicitacoes_lgpd','limites','envios_agendados']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

drop policy if exists sel on public.empresas;
create policy sel on public.empresas for select to authenticated
  using (id = (select public.minha_empresa()));

drop policy if exists sel on public.setores;
create policy sel on public.setores for select to authenticated
  using (empresa_id = (select public.minha_empresa()));

drop policy if exists sel on public.turnos;
create policy sel on public.turnos for select to authenticated
  using (empresa_id = (select public.minha_empresa()));

drop policy if exists sel on public.motivos;
create policy sel on public.motivos for select to authenticated
  using (empresa_id = (select public.minha_empresa()));

drop policy if exists sel on public.gestores;
create policy sel on public.gestores for select to authenticated
  using (empresa_id = (select public.minha_empresa()));

drop policy if exists sel on public.gestor_escopos;
create policy sel on public.gestor_escopos for select to authenticated
  using (exists (select 1 from public.gestores g where g.id = gestor_id and g.empresa_id = (select public.minha_empresa())));

drop policy if exists sel on public.colaboradores;
create policy sel on public.colaboradores for select to authenticated
  using (
    empresa_id = (select public.minha_empresa())
    and (
      setor_id = any ((select public.meus_setores_completos())::uuid[])
      or (setor_id::text || ':' || turno_id::text) = any ((select public.minhas_chaves_turno())::text[])
    )
  );

drop policy if exists sel on public.justificativas;
create policy sel on public.justificativas for select to authenticated
  using (
    empresa_id = (select public.minha_empresa())
    and (
      setor_id = any ((select public.meus_setores_completos())::uuid[])
      or (setor_id::text || ':' || turno_id::text) = any ((select public.minhas_chaves_turno())::text[])
    )
  );

drop policy if exists sel on public.aprovacoes;
create policy sel on public.aprovacoes for select to authenticated
  using (exists (select 1 from public.justificativas j where j.id = justificativa_id));

-- Lista de comprovantes (o arquivo em si só abre por link temporário do servidor)
drop policy if exists sel on public.anexos;
create policy sel on public.anexos for select to authenticated
  using (exists (select 1 from public.justificativas j where j.id = justificativa_id));

drop policy if exists sel on public.auditoria;
create policy sel on public.auditoria for select to authenticated
  using (empresa_id = (select public.minha_empresa()) and (select public.meu_cargo()) in ('admin','rh'));

-- Colaborador (sem login do Supabase) nunca lê direto: só pelo servidor.
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------
-- RELATÓRIOS (rodam com as permissões de quem chama — respeitam o RLS)
-- ---------------------------------------------------------------------
create or replace function public.rel_agregado(
  p_de date, p_ate date,
  p_setor uuid default null, p_turno uuid default null, p_tipo text default null,
  p_colab uuid default null, p_status text default 'validas'
) returns jsonb language sql stable security invoker set search_path = public as $$
  with base as (
    select j.* from justificativas j
    where j.data between p_de and p_ate
      and (p_setor is null or j.setor_id = p_setor)
      and (p_turno is null or j.turno_id = p_turno)
      and (p_tipo  is null or j.tipo = p_tipo)
      and (p_colab is null or j.colaborador_id = p_colab)
      and case p_status
            when 'aprovado' then j.status = 'aprovado'
            when 'todas'    then j.status <> 'cancelado'
            else j.status in ('pendente','aprovado') end
  )
  select jsonb_build_object(
    'total',          (select count(*) from base),
    'colaboradores',  (select count(distinct colaborador_id) from base),
    'minutos',        (select coalesce(sum(minutos), 0) from base where tipo <> 'chegada_adiantada'),
    'por_tipo',       (select coalesce(jsonb_object_agg(tipo, n), '{}') from (select tipo, count(*) n from base group by tipo) t),
    'por_turno',      (select coalesce(jsonb_agg(jsonb_build_object('id', turno_id, 'nome', nome, 'total', total, 'c', c) order by total desc), '[]')
                       from (select turno_id, max(turno_nome) nome, sum(n)::int total, jsonb_object_agg(tipo, n) c
                             from (select turno_id, turno_nome, tipo, count(*) n from base group by 1,2,3) a
                             group by turno_id) b),
    'por_setor',      (select coalesce(jsonb_agg(jsonb_build_object('id', b.setor_id, 'nome', s.nome, 'total', b.total, 'minutos', b.minutos) order by b.total desc), '[]')
                       from (select setor_id, count(*)::int total, coalesce(sum(minutos) filter (where tipo <> 'chegada_adiantada'), 0)::int minutos
                             from base group by setor_id) b
                       left join setores s on s.id = b.setor_id),
    'por_motivo',     (select coalesce(jsonb_agg(jsonb_build_object('nome', categoria, 'n', n) order by n desc, categoria), '[]')
                       from (select categoria, count(*)::int n from base group by categoria) m),
    'por_hora',       (select coalesce(jsonb_object_agg(h, n), '{}')
                       from (select extract(hour from case when tipo in ('chegada_atrasada','chegada_adiantada') then hora_chegada else hora_saida end)::int h,
                                    count(*)::int n
                             from base where tipo <> 'falta' group by 1) x where h is not null),
    'por_dia',        (select coalesce(jsonb_object_agg(d, n), '{}')
                       from (select extract(isodow from data)::int d, count(*)::int n from base group by 1) x),
    'ranking',        (select coalesce(jsonb_agg(r order by (r->>'total')::int desc, r->>'nome'), '[]') from (
                         select jsonb_build_object(
                           'id', colaborador_id,
                           'nome', max(colaborador_nome),
                           'cracha', max(colaborador_cracha),
                           'turno', (array_agg(turno_nome order by data desc))[1],
                           'total', count(*),
                           'minutos', coalesce(sum(minutos) filter (where tipo <> 'chegada_adiantada'), 0),
                           'ultima', max(data),
                           'c', jsonb_build_object(
                             'saida_antecipada',  count(*) filter (where tipo = 'saida_antecipada'),
                             'chegada_atrasada',  count(*) filter (where tipo = 'chegada_atrasada'),
                             'chegada_adiantada', count(*) filter (where tipo = 'chegada_adiantada'),
                             'intervalo',         count(*) filter (where tipo = 'intervalo'),
                             'falta',             count(*) filter (where tipo = 'falta'))
                         ) r
                         from base group by colaborador_id
                         order by count(*) desc limit 500) z)
  )
$$;

-- Evolução mensal por setor (visão da diretoria)
create or replace function public.rel_mensal(p_meses int default 12, p_setor uuid default null)
returns table (mes date, setor_id uuid, setor text, total int, minutos int, colaboradores int)
language sql stable security invoker set search_path = public as $$
  select date_trunc('month', j.data)::date, j.setor_id, s.nome,
         count(*)::int,
         coalesce(sum(j.minutos) filter (where j.tipo <> 'chegada_adiantada'), 0)::int,
         count(distinct j.colaborador_id)::int
  from justificativas j left join setores s on s.id = j.setor_id
  where j.data >= (date_trunc('month', current_date) - make_interval(months => greatest(p_meses, 1) - 1))::date
    and j.status in ('pendente','aprovado')
    and (p_setor is null or j.setor_id = p_setor)
  group by 1, 2, 3
  order by 1, 3
$$;

-- Colaboradores ativos por setor (para taxa por 100 colaboradores)
create or replace function public.headcount()
returns table (setor_id uuid, setor text, ativos int)
language sql stable security invoker set search_path = public as $$
  select c.setor_id, s.nome, count(*)::int
  from colaboradores c join setores s on s.id = c.setor_id
  where c.ativo group by 1, 2 order by 2
$$;

-- Quem passou do limite de recorrência configurado na empresa
create or replace function public.alertas_recorrencia()
returns table (colaborador_id uuid, nome text, cracha text, setor text, turno text, qtd int,
               minutos int, ultima date, tipos jsonb)
language sql stable security invoker set search_path = public as $$
  with cfg as (select recorrencia_qtd q, recorrencia_dias d from empresas where id = public.minha_empresa())
  select j.colaborador_id, max(j.colaborador_nome), max(j.colaborador_cracha), max(s.nome),
         (array_agg(j.turno_nome order by j.data desc))[1],
         count(*)::int,
         coalesce(sum(j.minutos) filter (where j.tipo <> 'chegada_adiantada'), 0)::int,
         max(j.data),
         jsonb_build_object(
           'saida_antecipada',  count(*) filter (where j.tipo = 'saida_antecipada'),
           'chegada_atrasada',  count(*) filter (where j.tipo = 'chegada_atrasada'),
           'chegada_adiantada', count(*) filter (where j.tipo = 'chegada_adiantada'),
           'intervalo',         count(*) filter (where j.tipo = 'intervalo'),
           'falta',             count(*) filter (where j.tipo = 'falta'))
  from justificativas j
  join setores s on s.id = j.setor_id
  cross join cfg
  where j.status in ('pendente','aprovado')
    and j.data >= current_date - cfg.d
  group by j.colaborador_id, cfg.q
  having count(*) >= cfg.q
  order by count(*) desc
$$;

-- ---------------------------------------------------------------------
-- Rotinas internas (só o servidor chama)
-- ---------------------------------------------------------------------
-- Limite de tentativas (senha/PIN, formulários públicos)
create or replace function public.consumir_limite(p_chave text, p_max int, p_janela_seg int)
returns boolean language plpgsql security definer set search_path = public as $$
declare c int;
begin
  insert into limites (chave, contador, expira_em)
  values (p_chave, 1, now() + make_interval(secs => p_janela_seg))
  on conflict (chave) do update set
    contador  = case when limites.expira_em < now() then 1 else limites.contador + 1 end,
    expira_em = case when limites.expira_em < now() then now() + make_interval(secs => p_janela_seg) else limites.expira_em end
  returning contador into c;
  return c <= p_max;
end $$;

-- Apaga auditoria antiga (retenção)
create or replace function public.purgar_auditoria(p_empresa uuid, p_antes timestamptz)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform set_config('app.purga', 'on', true);
  delete from auditoria where empresa_id = p_empresa and criado_em < p_antes;
  get diagnostics n = row_count;
  return n;
end $$;

-- Motivos e regra padrão para uma empresa nova
create or replace function public.preparar_empresa(p_empresa uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into motivos (empresa_id, nome, sensivel, exige_anexo, ordem) values
    (p_empresa, 'Saúde / consulta médica',        true,  true,  1),
    (p_empresa, 'Saúde de familiar',              true,  false, 2),
    (p_empresa, 'Transporte / trânsito',          false, false, 3),
    (p_empresa, 'Assuntos pessoais / documentos', false, false, 4),
    (p_empresa, 'Estudos / prova',                false, false, 5),
    (p_empresa, 'Problema em casa / emergência',  false, false, 6),
    (p_empresa, 'Luto',                           false, false, 7),
    (p_empresa, 'Hora extra / convocação',        false, false, 8),
    (p_empresa, 'Outro',                          false, false, 99)
  on conflict do nothing;
  insert into regras_aprovacao (empresa_id, nome, cargos_nivel1)
  select p_empresa, 'Padrão: qualquer liderança acima do colaborador (líder, analista, coordenador, supervisor, gerente ou diretor)',
         array['lider','analista','coordenador','supervisor','gerente','diretoria']
  where not exists (select 1 from regras_aprovacao where empresa_id = p_empresa);
end $$;

revoke execute on function public.consumir_limite(text,int,int)     from public, anon, authenticated;
revoke execute on function public.purgar_auditoria(uuid,timestamptz) from public, anon, authenticated;
revoke execute on function public.preparar_empresa(uuid)             from public, anon, authenticated;
revoke execute on function public.rel_agregado(date,date,uuid,uuid,text,uuid,text) from anon;
revoke execute on function public.rel_mensal(int,uuid)   from anon;
revoke execute on function public.headcount()            from anon;
revoke execute on function public.alertas_recorrencia()  from anon;

-- Tempo real no painel
do $$
begin
  alter publication supabase_realtime add table public.justificativas;
exception when duplicate_object then null;
end $$;


-- =====================================================================
--  JUSTIFICATIVAS · 05 · SETOR > ÁREA > TURNO, AUTOCADASTRO E FOTO
--  Rode depois do 01/02 (ou do instalar_tudo.sql). Pode rodar de novo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Áreas (subdivisão opcional de um setor. Ex.: Biodiesel > Produção)
-- ---------------------------------------------------------------------
create table if not exists public.areas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  setor_id    uuid not null references public.setores(id) on delete cascade,
  nome        text not null,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now(),
  unique (setor_id, nome)
);
create index if not exists areas_setor_idx on public.areas (setor_id);

-- Colaborador: área, situação do cadastro e foto
alter table public.colaboradores add column if not exists area_id uuid references public.areas(id) on delete set null;
alter table public.colaboradores add column if not exists cadastro_status text not null default 'aprovado';
alter table public.colaboradores add column if not exists cadastro_origem text not null default 'rh';
alter table public.colaboradores add column if not exists cadastro_motivo_recusa text;
alter table public.colaboradores add column if not exists validado_por uuid references public.gestores(id) on delete set null;
alter table public.colaboradores add column if not exists validado_em timestamptz;
alter table public.colaboradores add column if not exists foto_caminho text;
do $$ begin
  alter table public.colaboradores add constraint colab_cadastro_status_chk
    check (cadastro_status in ('pendente','aprovado','recusado'));
exception when duplicate_object then null; end $$;
create index if not exists colab_pendentes_idx on public.colaboradores (empresa_id, cadastro_status) where cadastro_status = 'pendente';

-- Justificativa guarda a área do momento (histórico)
alter table public.justificativas add column if not exists area_id uuid references public.areas(id) on delete set null;
alter table public.justificativas add column if not exists area_nome text;

-- Escopo do gestor: setor, e opcionalmente área e/ou turno
alter table public.gestor_escopos add column if not exists area_id uuid references public.areas(id) on delete cascade;
alter table public.gestor_escopos drop constraint if exists gestor_escopos_gestor_id_setor_id_turno_id_key;
create unique index if not exists gestor_escopos_unico on public.gestor_escopos
  (gestor_id, setor_id, coalesce(area_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(turno_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Empresa: código para autocadastro
alter table public.empresas add column if not exists autocadastro_ativo boolean not null default true;
alter table public.empresas add column if not exists codigo_cadastro text;
alter table public.empresas alter column codigo_cadastro set default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
update public.empresas
   set codigo_cadastro = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
 where codigo_cadastro is null;

-- ---------------------------------------------------------------------
-- Segurança: escopo por setor + área + turno
--   chave do escopo: <setor>:<área ou *>:<turno ou *>
-- ---------------------------------------------------------------------
drop policy if exists sel on public.colaboradores;
drop policy if exists sel on public.justificativas;
drop function if exists public.meus_setores_completos();
drop function if exists public.minhas_chaves_turno();
drop function if exists public.meus_escopos();

create or replace function public.meus_escopos()
returns table (setor_id uuid, area_id uuid, turno_id uuid)
language sql stable security definer set search_path = public as $$
  with eu as (
    select g.id, g.empresa_id from gestores g
    where g.ativo and g.empresa_id = public.minha_empresa()
      and lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    limit 1
  ),
  ids as (
    select id from eu
    union
    select d.gestor_id from delegacoes d join eu on d.substituto_id = eu.id
    join gestores dg on dg.id = d.gestor_id and dg.ativo
    where current_date between d.inicio and d.fim
  ),
  amplo as (
    select 1 from gestores g
    where g.id in (select id from ids)
      and g.cargo in ('rh','diretoria','admin')
      and not exists (select 1 from gestor_escopos x where x.gestor_id = g.id)
  )
  select s.id, null::uuid, null::uuid from setores s
  where s.empresa_id = (select empresa_id from eu) and exists (select 1 from amplo)
  union
  select x.setor_id, x.area_id, x.turno_id from gestor_escopos x where x.gestor_id in (select id from ids)
$$;

create or replace function public.minhas_chaves()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct
           setor_id::text || ':' || coalesce(area_id::text, '*') || ':' || coalesce(turno_id::text, '*')), '{}')
  from public.meus_escopos()
$$;

-- chaves que um registro (setor, área, turno) satisfaz
create or replace function public.chaves_do_registro(p_setor uuid, p_area uuid, p_turno uuid)
returns text[] language sql immutable as $$
  select array[
    p_setor::text || ':*:*',
    p_setor::text || ':' || coalesce(p_area::text, '-') || ':*',
    p_setor::text || ':*:' || p_turno::text,
    p_setor::text || ':' || coalesce(p_area::text, '-') || ':' || p_turno::text
  ]
$$;

create policy sel on public.colaboradores for select to authenticated
  using (
    empresa_id = (select public.minha_empresa())
    and public.chaves_do_registro(setor_id, area_id, turno_id) && (select public.minhas_chaves())::text[]
  );

create policy sel on public.justificativas for select to authenticated
  using (
    empresa_id = (select public.minha_empresa())
    and public.chaves_do_registro(setor_id, area_id, turno_id) && (select public.minhas_chaves())::text[]
  );

alter table public.areas enable row level security;
drop policy if exists sel on public.areas;
create policy sel on public.areas for select to authenticated
  using (empresa_id = (select public.minha_empresa()));
revoke all on public.areas from anon;

-- Fotos de perfil (bucket privado, até 1 MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Relatório com filtro e quebra por área (substitui a versão sem área)
drop function if exists public.rel_agregado(date,date,uuid,uuid,text,uuid,text);
create or replace function public.rel_agregado(
  p_de date, p_ate date,
  p_setor uuid default null, p_turno uuid default null, p_tipo text default null,
  p_colab uuid default null, p_status text default 'validas', p_area uuid default null
) returns jsonb language sql stable security invoker set search_path = public as $$
  with base as (
    select j.* from justificativas j
    where j.data between p_de and p_ate
      and (p_setor is null or j.setor_id = p_setor)
      and (p_turno is null or j.turno_id = p_turno)
      and (p_area  is null or j.area_id = p_area)
      and (p_tipo  is null or j.tipo = p_tipo)
      and (p_colab is null or j.colaborador_id = p_colab)
      and case p_status
            when 'aprovado' then j.status = 'aprovado'
            when 'todas'    then j.status <> 'cancelado'
            else j.status in ('pendente','aprovado') end
  )
  select jsonb_build_object(
    'total',          (select count(*) from base),
    'colaboradores',  (select count(distinct colaborador_id) from base),
    'minutos',        (select coalesce(sum(minutos), 0) from base where tipo <> 'chegada_adiantada'),
    'por_tipo',       (select coalesce(jsonb_object_agg(tipo, n), '{}') from (select tipo, count(*) n from base group by tipo) t),
    'por_turno',      (select coalesce(jsonb_agg(jsonb_build_object('id', turno_id, 'nome', nome, 'total', total, 'c', c) order by total desc), '[]')
                       from (select turno_id, max(turno_nome) nome, sum(n)::int total, jsonb_object_agg(tipo, n) c
                             from (select turno_id, turno_nome, tipo, count(*) n from base group by 1,2,3) a
                             group by turno_id) b),
    'por_setor',      (select coalesce(jsonb_agg(jsonb_build_object('id', b.setor_id, 'nome', s.nome, 'total', b.total, 'minutos', b.minutos) order by b.total desc), '[]')
                       from (select setor_id, count(*)::int total, coalesce(sum(minutos) filter (where tipo <> 'chegada_adiantada'), 0)::int minutos
                             from base group by setor_id) b
                       left join setores s on s.id = b.setor_id),
    'por_area',       (select coalesce(jsonb_agg(jsonb_build_object('id', area_id, 'nome', nome, 'total', total) order by total desc), '[]')
                       from (select area_id, max(area_nome) nome, count(*)::int total from base where area_id is not null group by area_id) x),
    'por_motivo',     (select coalesce(jsonb_agg(jsonb_build_object('nome', categoria, 'n', n) order by n desc, categoria), '[]')
                       from (select categoria, count(*)::int n from base group by categoria) m),
    'por_hora',       (select coalesce(jsonb_object_agg(h, n), '{}')
                       from (select extract(hour from case when tipo in ('chegada_atrasada','chegada_adiantada') then hora_chegada else hora_saida end)::int h,
                                    count(*)::int n
                             from base where tipo <> 'falta' group by 1) x where h is not null),
    'por_dia',        (select coalesce(jsonb_object_agg(d, n), '{}')
                       from (select extract(isodow from data)::int d, count(*)::int n from base group by 1) x),
    'ranking',        (select coalesce(jsonb_agg(r order by (r->>'total')::int desc, r->>'nome'), '[]') from (
                         select jsonb_build_object(
                           'id', colaborador_id,
                           'nome', max(colaborador_nome),
                           'cracha', max(colaborador_cracha),
                           'turno', (array_agg(turno_nome order by data desc))[1],
                           'total', count(*),
                           'minutos', coalesce(sum(minutos) filter (where tipo <> 'chegada_adiantada'), 0),
                           'ultima', max(data),
                           'c', jsonb_build_object(
                             'saida_antecipada',  count(*) filter (where tipo = 'saida_antecipada'),
                             'chegada_atrasada',  count(*) filter (where tipo = 'chegada_atrasada'),
                             'chegada_adiantada', count(*) filter (where tipo = 'chegada_adiantada'),
                             'intervalo',         count(*) filter (where tipo = 'intervalo'),
                             'falta',             count(*) filter (where tipo = 'falta'))
                         ) r
                         from base group by colaborador_id
                         order by count(*) desc limit 500) z)
  )
$$;
revoke execute on function public.rel_agregado(date,date,uuid,uuid,text,uuid,text,uuid) from anon;

-- Alertas de recorrência trazem a área
drop function if exists public.alertas_recorrencia();
create or replace function public.alertas_recorrencia()
returns table (colaborador_id uuid, nome text, cracha text, setor text, area text, turno text, qtd int,
               minutos int, ultima date, tipos jsonb)
language sql stable security invoker set search_path = public as $$
  with cfg as (select recorrencia_qtd q, recorrencia_dias d from empresas where id = public.minha_empresa())
  select j.colaborador_id, max(j.colaborador_nome), max(j.colaborador_cracha), max(s.nome),
         (array_agg(j.area_nome order by j.data desc))[1],
         (array_agg(j.turno_nome order by j.data desc))[1],
         count(*)::int,
         coalesce(sum(j.minutos) filter (where j.tipo <> 'chegada_adiantada'), 0)::int,
         max(j.data),
         jsonb_build_object(
           'saida_antecipada',  count(*) filter (where j.tipo = 'saida_antecipada'),
           'chegada_atrasada',  count(*) filter (where j.tipo = 'chegada_atrasada'),
           'chegada_adiantada', count(*) filter (where j.tipo = 'chegada_adiantada'),
           'intervalo',         count(*) filter (where j.tipo = 'intervalo'),
           'falta',             count(*) filter (where j.tipo = 'falta'))
  from justificativas j
  join setores s on s.id = j.setor_id
  cross join cfg
  where j.status in ('pendente','aprovado')
    and j.data >= current_date - cfg.d
  group by j.colaborador_id, cfg.q
  having count(*) >= cfg.q
  order by count(*) desc
$$;
revoke execute on function public.alertas_recorrencia() from anon;


-- =====================================================================
--  JUSTIFICATIVAS · 08 · HIERARQUIA DE APROVAÇÃO
--  Quando quem registra a justificativa também é gestor:
--    líder     → só analista, supervisor e coordenador veem e aprovam
--    analista  → só supervisor e coordenador veem e aprovam
--    supervisor/coordenador → só supervisor/coordenador (nunca a própria pessoa)
--  Rode depois do 05. Pode rodar de novo.
-- =====================================================================

-- Gestor ligado ao próprio crachá de colaborador
alter table public.gestores add column if not exists cracha text;
create unique index if not exists gestores_cracha_unico on public.gestores (empresa_id, cracha) where cracha is not null;

-- Justificativa guarda o cargo de quem registrou (0 = colaborador)
alter table public.justificativas add column if not exists solicitante_cargo text;
alter table public.justificativas add column if not exists solicitante_nivel int not null default 0;

-- Nível de quem está logado (considera substituições do dia)
create or replace function public.meu_nivel()
returns int language sql stable security definer set search_path = public as $$
  with eu as (
    select g.id from gestores g
    where g.ativo and g.empresa_id = public.minha_empresa()
      and lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    limit 1
  ),
  ids as (
    select id from eu
    union
    select d.gestor_id from delegacoes d join eu on d.substituto_id = eu.id
    join gestores dg on dg.id = d.gestor_id and dg.ativo
    where current_date between d.inicio and d.fim
  )
  select coalesce(max(case g.cargo when 'lider' then 1 when 'analista' then 2
                                   when 'supervisor' then 3 when 'coordenador' then 3 else 9 end), 0)
  from gestores g where g.id in (select id from ids)
$$;

create or replace function public.meu_cracha()
returns text language sql stable security definer set search_path = public as $$
  select g.cracha from gestores g
  where g.ativo and g.empresa_id = public.minha_empresa()
    and lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;
revoke execute on function public.meu_nivel() from anon;
revoke execute on function public.meu_cracha() from anon;

-- Leitura das justificativas: área + hierarquia
drop policy if exists sel on public.justificativas;
create policy sel on public.justificativas for select to authenticated
  using (
    empresa_id = (select public.minha_empresa())
    and public.chaves_do_registro(setor_id, area_id, turno_id) && (select public.minhas_chaves())::text[]
    and (
      solicitante_nivel = 0
      or (
        ((select public.meu_nivel()) > solicitante_nivel
          or (solicitante_nivel >= 3 and (select public.meu_nivel()) >= solicitante_nivel))
        and colaborador_cracha is distinct from (select public.meu_cracha())
      )
    )
  );


-- =====================================================================
--  JUSTIFICATIVAS · 10 · CORREÇÃO DE VISIBILIDADE
--  1) Justificativas sem área recebem a área do colaborador
--  2) Gestor de uma área também enxerga justificativas "sem área" do seu setor
--     (nada fica invisível para a gestão)
--  Rode depois do 05 (e do 08, se já rodou). Pode rodar de novo.
-- =====================================================================

-- 1) Preenche a área que faltou
update public.justificativas j
   set area_id = c.area_id, area_nome = a.nome
  from public.colaboradores c
  join public.areas a on a.id = c.area_id
 where j.colaborador_id = c.id
   and j.area_id is null
   and c.area_id is not null
   and c.setor_id = j.setor_id;

-- 2) Chaves de acesso: quem cuida de uma área também cobre os registros sem área do setor
create or replace function public.minhas_chaves()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct k), '{}') from (
    select setor_id::text || ':' || coalesce(area_id::text, '*') || ':' || coalesce(turno_id::text, '*') as k
    from public.meus_escopos()
    union all
    select setor_id::text || ':-:' || coalesce(turno_id::text, '*')
    from public.meus_escopos() where area_id is not null
  ) x
$$;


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

-- Códigos do Senior (integração com o ponto)
alter table public.turnos  add column if not exists codigo_senior text;
alter table public.motivos add column if not exists codigo_senior text;
alter table public.empresas add column if not exists codigo_folga_senior text default '996';

-- =====================================================================
--  JUSTIFICATIVAS · 14 · HIERARQUIA COMPLETA
--    Líder < Analista < Coordenador < Supervisor < Gerente < Diretor
--  A justificativa de quem é da gestão só é vista e aprovada por cargo ACIMA.
--  (Sem ninguém acima cobrindo a área, RH/administração decidem.)
--  Rode depois do 08. Pode rodar de novo.
-- =====================================================================

-- 1) Novo cargo: gerente
alter table public.gestores drop constraint if exists gestores_cargo_check;
alter table public.gestores add constraint gestores_cargo_check
  check (cargo in ('lider','analista','coordenador','supervisor','gerente','diretoria','rh','admin'));

-- 2) Nível de quem está logado (considera substituições do dia)
create or replace function public.nivel_do_cargo(p_cargo text)
returns int language sql immutable as $$
  select case p_cargo
    when 'lider' then 1 when 'analista' then 2 when 'coordenador' then 3
    when 'supervisor' then 4 when 'gerente' then 5 when 'diretoria' then 6
    when 'rh' then 9 when 'admin' then 9 else 0 end
$$;

create or replace function public.meu_nivel()
returns int language sql stable security definer set search_path = public as $$
  with eu as (
    select g.id from gestores g
    where g.ativo and g.empresa_id = public.minha_empresa()
      and lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    limit 1
  ),
  ids as (
    select id from eu
    union
    select d.gestor_id from delegacoes d join eu on d.substituto_id = eu.id
    join gestores dg on dg.id = d.gestor_id and dg.ativo
    where current_date between d.inicio and d.fim
  )
  select coalesce(max(public.nivel_do_cargo(g.cargo)), 0) from gestores g where g.id in (select id from ids)
$$;
revoke execute on function public.meu_nivel() from anon;

-- 3) Leitura: só quem está acima enxerga a justificativa de alguém da gestão
drop policy if exists sel on public.justificativas;
create policy sel on public.justificativas for select to authenticated
  using (
    empresa_id = (select public.minha_empresa())
    and public.chaves_do_registro(setor_id, area_id, turno_id) && (select public.minhas_chaves())::text[]
    and (
      solicitante_nivel = 0
      or (
        (select public.meu_nivel()) > solicitante_nivel
        and colaborador_cracha is distinct from (select public.meu_cracha())
      )
    )
  );


-- =====================================================================
--  JUSTIFICATIVAS · 15 · "APROVADO POR" COMPLETO + REGRA PADRÃO
--  1) Guarda quem decidiu como era na hora: nome · cargo · setor › área · turno
--  2) Justificativa de colaborador: qualquer faixa acima pode validar
--     (líder do turno, analista, coordenador, supervisor, gerente, diretor)
--  Pode rodar de novo.
-- =====================================================================
alter table public.justificativas add column if not exists decidido_por_desc text;
alter table public.aprovacoes     add column if not exists gestor_desc text;

-- Decisões antigas: preenche com nome e cargo de quem decidiu
update public.justificativas j
   set decidido_por_desc = g.nome || ' · ' || case g.cargo
         when 'lider' then 'Líder' when 'analista' then 'Analista' when 'coordenador' then 'Coordenador'
         when 'supervisor' then 'Supervisor' when 'gerente' then 'Gerente' when 'diretoria' then 'Diretor'
         when 'rh' then 'RH' else 'Administrador' end
  from public.gestores g
 where g.id = j.decidido_por and j.decidido_por_desc is null;

update public.aprovacoes a
   set gestor_desc = g.nome || ' · ' || case g.cargo
         when 'lider' then 'Líder' when 'analista' then 'Analista' when 'coordenador' then 'Coordenador'
         when 'supervisor' then 'Supervisor' when 'gerente' then 'Gerente' when 'diretoria' then 'Diretor'
         when 'rh' then 'RH' else 'Administrador' end
  from public.gestores g
 where g.id = a.gestor_id and a.gestor_desc is null;

-- Regra padrão (1 etapa): todos os cargos de liderança podem validar a justificativa do colaborador
update public.regras_aprovacao
   set cargos_nivel1 = array['lider','analista','coordenador','supervisor','gerente','diretoria']
 where cargos_nivel2 is null
   and cargos_nivel1 <@ array['lider','analista','coordenador','supervisor','gerente','diretoria']
   and array['lider','analista','supervisor','coordenador'] <@ cargos_nivel1;

alter table public.regras_aprovacao alter column cargos_nivel1
  set default array['lider','analista','coordenador','supervisor','gerente','diretoria'];

-- Pendentes de colaboradores (não de gestores) passam a aceitar todas as faixas
update public.justificativas
   set cargos_nivel1 = array['lider','analista','coordenador','supervisor','gerente','diretoria']
 where status = 'pendente' and solicitante_nivel = 0 and niveis_exigidos = 1
   and array['lider','analista','supervisor','coordenador'] <@ cargos_nivel1;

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


-- =====================================================================
--  JUSTIFICATIVAS · 17 · AVISO ANTECIPADO CONFIRMADO PELA GESTÃO
--  · Sem e-mail "PREVISTO" para o RH (quem se organiza é o setor)
--  · No dia, 30 min depois do horário previsto, a gestão da área recebe
--    (Teams, e-mail e painel) a pergunta "ele veio trabalhar?"
--  · O e-mail oficial só vai para o RH quando alguém confirmar.
--    Sem resposta no prazo de escalonamento, sobe para o nível acima.
--  Rode depois do 16. Pode rodar de novo.
-- =====================================================================
alter table public.justificativas add column if not exists pergunta_em        timestamptz;
alter table public.justificativas add column if not exists pergunta_enviada   boolean not null default false;
alter table public.justificativas add column if not exists pergunta_escalada  boolean not null default false;

create index if not exists just_pergunta_idx on public.justificativas (empresa_id, pergunta_em)
  where status = 'aprovado' and confirmacao is null;

-- PREVISTO para o RH desligado; pergunta 30 min depois do horário previsto
alter table public.empresas alter column email_previsto set default false;
alter table public.empresas alter column janela_confirmacao_min set default 30;
update public.empresas set email_previsto = false;
update public.empresas set janela_confirmacao_min = 30 where janela_confirmacao_min = 120;


-- =====================================================================
--  JUSTIFICATIVAS · 18 · PILOTO, MODO SOMENTE LEITURA E EXCLUSÃO
--  · Empresa em piloto: aviso 15 dias antes do fim
--  · Fim do piloto sem assinatura: modo somente leitura (consulta,
--    relatórios e exportação continuam; nada novo entra)
--  · 30 dias depois: exclusão dos dados, com aviso 7 dias antes e
--    comprovante (protocolo) enviado ao cliente
--  Empresas que já existem continuam como "ativa" (assinatura).
--  Rode depois do 17. Pode rodar de novo.
-- =====================================================================
alter table public.empresas add column if not exists situacao              text not null default 'ativa';
alter table public.empresas add column if not exists piloto_fim            date;
alter table public.empresas add column if not exists somente_leitura_desde timestamptz;
alter table public.empresas add column if not exists exclusao_em           timestamptz;
alter table public.empresas add column if not exists aviso_fim_piloto_em   timestamptz;
alter table public.empresas add column if not exists aviso_exclusao_em     timestamptz;

do $$ begin
  alter table public.empresas add constraint empresas_situacao_ck check (situacao in ('piloto','ativa','somente_leitura'));
exception when duplicate_object then null; end $$;

-- Comprovantes de exclusão: ficam guardados depois que os dados da empresa somem
create table if not exists public.plataforma_exclusoes (
  id            uuid primary key default gen_random_uuid(),
  protocolo     text not null unique,
  empresa_id    uuid not null,          -- sem vínculo: a empresa não existe mais
  empresa_nome  text not null,
  empresa_slug  text not null,
  motivo        text not null,
  contagens     jsonb not null,
  arquivos      int not null default 0,
  resumo_hash   text not null,          -- SHA-256 do resumo enviado ao cliente
  enviado_para  text,
  executado_em  timestamptz not null default now()
);
alter table public.plataforma_exclusoes enable row level security;  -- só o servidor acessa
revoke all on public.plataforma_exclusoes from anon, authenticated;

-- Conta e apaga tudo da empresa (inclusive a auditoria, que normalmente é imutável)
create or replace function public.excluir_dados_empresa(p_empresa uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb;
begin
  select jsonb_build_object(
    'colaboradores',  (select count(*) from colaboradores  where empresa_id = p_empresa),
    'gestores',       (select count(*) from gestores       where empresa_id = p_empresa),
    'justificativas', (select count(*) from justificativas where empresa_id = p_empresa),
    'aprovacoes',     (select count(*) from aprovacoes     where empresa_id = p_empresa),
    'anexos',         (select count(*) from anexos         where empresa_id = p_empresa),
    'auditoria',      (select count(*) from auditoria      where empresa_id = p_empresa)
  ) into c;
  perform set_config('app.purga', 'on', true);
  delete from auditoria where empresa_id = p_empresa;
  delete from empresas  where id = p_empresa;   -- o resto sai em cascata
  return c;
end $$;
revoke execute on function public.excluir_dados_empresa(uuid) from public, anon, authenticated;


-- =====================================================================
--  JUSTIFICATIVAS · 19 · MOTIVO DA FALHA DO E-MAIL
--  Guarda o último erro de envio do e-mail oficial, para o cartão
--  mostrar "e-mail NÃO enviado: <motivo>". Pode rodar de novo.
-- =====================================================================
alter table public.justificativas add column if not exists email_erro    text;
alter table public.justificativas add column if not exists email_erro_em timestamptz;


-- =====================================================================
--  JUSTIFICATIVAS · 20 · VÁRIAS UNIDADES POR EMPRESA + TROCA DE APELIDO
--  1) Unidades (plantas/filiais): cada uma com centro, raio, rede e
--     quiosques próprios; setores e áreas ficam ligados à sua unidade
--  2) Troca do apelido do link (/e/apelido) com redirecionamento do
--     apelido antigo
--  3) Barralcool: /e/minha-empresa passa a ser /e/barralcool
--  Rode depois do 19. Pode rodar de novo.
-- =====================================================================

-- ---------- Unidades ----------
create table if not exists public.unidades (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas(id) on delete cascade,
  nome          text not null check (length(nome) between 2 and 80),
  cerca_lat     double precision,
  cerca_lng     double precision,
  cerca_raio_m  int not null default 1500 check (cerca_raio_m between 50 and 20000),
  redes         text,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  unique (empresa_id, nome)
);
create index if not exists unidades_empresa_idx on public.unidades (empresa_id);
alter table public.unidades enable row level security;
drop policy if exists sel on public.unidades;
create policy sel on public.unidades for select to authenticated
  using (empresa_id = (select public.minha_empresa()));

alter table public.setores   add column if not exists unidade_id uuid references public.unidades(id) on delete set null;
alter table public.areas     add column if not exists unidade_id uuid references public.unidades(id) on delete set null;
alter table public.quiosques add column if not exists unidade_id uuid references public.unidades(id) on delete set null;

-- Empresas que já tinham o centro configurado: vira a "Unidade principal",
-- e todos os setores e quiosques passam a pertencer a ela
insert into public.unidades (empresa_id, nome, cerca_lat, cerca_lng, cerca_raio_m, redes)
select e.id, 'Unidade principal', e.cerca_lat, e.cerca_lng, coalesce(e.cerca_raio_m, 1500), e.redes_empresa
  from public.empresas e
 where (e.cerca_lat is not null or coalesce(e.redes_empresa, '') <> '')
   and not exists (select 1 from public.unidades u where u.empresa_id = e.id)
on conflict do nothing;

update public.setores s set unidade_id = u.id
  from public.unidades u
 where u.empresa_id = s.empresa_id and u.nome = 'Unidade principal' and s.unidade_id is null
   and (select count(*) from public.unidades x where x.empresa_id = s.empresa_id) = 1;

update public.quiosques q set unidade_id = u.id
  from public.unidades u
 where u.empresa_id = q.empresa_id and u.nome = 'Unidade principal' and q.unidade_id is null
   and (select count(*) from public.unidades x where x.empresa_id = q.empresa_id) = 1;

-- ---------- Apelidos antigos (para o link antigo continuar funcionando) ----------
create table if not exists public.empresa_apelidos_antigos (
  apelido     text primary key,
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  criado_em   timestamptz not null default now()
);
alter table public.empresa_apelidos_antigos enable row level security;
revoke all on public.empresa_apelidos_antigos from anon, authenticated;

create or replace function public.trocar_apelido_empresa(p_atual text, p_novo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_novo !~ '^[a-z0-9-]{2,40}$' then raise exception 'Apelido inválido: use letras minúsculas, números e hífen.'; end if;
  select id into v_id from empresas where slug = p_atual;
  if v_id is null then raise exception 'Empresa com apelido % não encontrada.', p_atual; end if;
  if exists (select 1 from empresas where slug = p_novo and id <> v_id)
     or exists (select 1 from empresa_apelidos_antigos where apelido = p_novo and empresa_id <> v_id) then
    raise exception 'O apelido % já está em uso.', p_novo;
  end if;
  delete from empresa_apelidos_antigos where apelido = p_novo;          -- voltando a um apelido antigo da mesma empresa
  insert into empresa_apelidos_antigos (apelido, empresa_id) values (p_atual, v_id) on conflict (apelido) do nothing;
  update empresas set slug = p_novo where id = v_id;
end $$;
revoke execute on function public.trocar_apelido_empresa(text, text) from public, anon, authenticated;


-- =====================================================================
--  21 · Monitoramento, suporte, rotinas por empresa, Marco Civil
-- =====================================================================
-- ---------- Erros do sistema (agrupados por "impressão digital") ----------
create table if not exists public.erros_sistema (
  id           bigserial primary key,
  fingerprint  text not null unique,
  origem       text not null,              -- servidor | navegador | rotina | email
  mensagem     text not null,
  detalhe      text,
  rota         text,
  empresa_id   uuid references public.empresas(id) on delete set null,
  usuario      text,
  contagem     int not null default 1,
  primeiro_em  timestamptz not null default now(),
  ultimo_em    timestamptz not null default now(),
  alertado_em  timestamptz,
  resolvido    boolean not null default false,
  resolvido_em timestamptz
);
create index if not exists erros_sistema_abertos on public.erros_sistema (resolvido, ultimo_em desc);
alter table public.erros_sistema enable row level security;   -- só o servidor (service role) acessa

-- Registra (ou soma) um erro de forma atômica; devolve se é preciso alertar
create or replace function public.registrar_erro(
  p_fp text, p_origem text, p_msg text, p_detalhe text, p_rota text, p_empresa uuid, p_usuario text, p_intervalo_min int default 60
) returns jsonb language plpgsql security definer set search_path = public as $$
declare r erros_sistema;
declare alertar boolean;
begin
  insert into erros_sistema as e (fingerprint, origem, mensagem, detalhe, rota, empresa_id, usuario)
  values (p_fp, p_origem, left(p_msg, 1000), left(p_detalhe, 4000), left(p_rota, 300), p_empresa, left(p_usuario, 200))
  on conflict (fingerprint) do update set
    contagem = e.contagem + 1,
    ultimo_em = now(),
    detalhe = coalesce(excluded.detalhe, e.detalhe),
    empresa_id = coalesce(excluded.empresa_id, e.empresa_id),
    usuario = coalesce(excluded.usuario, e.usuario),
    resolvido = false,              -- voltou a acontecer: reabre
    resolvido_em = null
  returning * into r;
  alertar := r.alertado_em is null or r.alertado_em < now() - make_interval(mins => p_intervalo_min) or r.contagem = 1;
  if alertar then update erros_sistema set alertado_em = now() where id = r.id; end if;
  return jsonb_build_object('id', r.id, 'contagem', r.contagem, 'alertar', alertar, 'novo', r.contagem = 1);
end $$;
revoke execute on function public.registrar_erro(text,text,text,text,text,uuid,text,int) from public, anon, authenticated;

-- ---------- Execuções das rotinas agendadas ----------
create table if not exists public.rotinas_execucoes (
  rotina        text primary key,            -- emails | diario | escalonar
  ultima_inicio timestamptz,
  ultima_fim    timestamptz,
  ultima_ok     boolean,
  ultima_msg    text,
  duracao_ms    int,
  falhas_seguidas int not null default 0
);
alter table public.rotinas_execucoes enable row level security;

-- ---------- Versão do banco (o sistema confere se os scripts foram todos rodados) ----------
create table if not exists public.versoes_banco (
  numero      int primary key,
  aplicado_em timestamptz not null default now()
);
alter table public.versoes_banco enable row level security;
insert into public.versoes_banco (numero) values (21) on conflict do nothing;

-- ---------- Chamados de suporte ----------
create table if not exists public.chamados (
  id            uuid primary key default gen_random_uuid(),
  protocolo     text not null unique,
  empresa_id    uuid references public.empresas(id) on delete set null,
  empresa_nome  text,
  origem        text not null check (origem in ('gestao','colaborador','publico')),
  nome          text,
  contato       text,
  assunto       text not null,
  mensagem      text not null,
  pagina        text,
  navegador     text,
  status        text not null default 'aberto' check (status in ('aberto','em_andamento','resolvido')),
  resposta      text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists chamados_status on public.chamados (status, criado_em desc);
alter table public.chamados enable row level security;

-- ---------- Marco Civil (Lei 12.965/2014, art. 15): registros de acesso por 6 meses ----------
-- Quando uma empresa é excluída, os registros de acesso (IP, data/hora, ação) dos últimos 6 meses
-- são guardados aqui, sem o conteúdo das justificativas, e apagados automaticamente depois.
create table if not exists public.registros_acesso_retidos (
  id          bigserial primary key,
  empresa_id  uuid,                 -- sem chave estrangeira: a empresa já não existe
  empresa_nome text,
  ator_tipo   text,
  ator_id     uuid,
  acao        text,
  ip          text,
  user_agent  text,
  criado_em   timestamptz not null,
  apagar_em   timestamptz not null
);
create index if not exists registros_acesso_retidos_apagar on public.registros_acesso_retidos (apagar_em);
alter table public.registros_acesso_retidos enable row level security;

create or replace function public.excluir_dados_empresa(p_empresa uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb;
declare v_nome text;
begin
  select nome into v_nome from empresas where id = p_empresa;
  select jsonb_build_object(
    'colaboradores',  (select count(*) from colaboradores  where empresa_id = p_empresa),
    'gestores',       (select count(*) from gestores       where empresa_id = p_empresa),
    'justificativas', (select count(*) from justificativas where empresa_id = p_empresa),
    'aprovacoes',     (select count(*) from aprovacoes     where empresa_id = p_empresa),
    'anexos',         (select count(*) from anexos         where empresa_id = p_empresa),
    'auditoria',      (select count(*) from auditoria      where empresa_id = p_empresa)
  ) into c;
  insert into registros_acesso_retidos (empresa_id, empresa_nome, ator_tipo, ator_id, acao, ip, user_agent, criado_em, apagar_em)
  select empresa_id, v_nome, ator_tipo, ator_id, acao, ip, user_agent, criado_em, criado_em + interval '6 months'
  from auditoria where empresa_id = p_empresa and ip is not null and criado_em > now() - interval '6 months';
  c := c || jsonb_build_object('registros_acesso_retidos', (select count(*) from registros_acesso_retidos where empresa_id = p_empresa));
  perform set_config('app.purga', 'on', true);
  delete from auditoria where empresa_id = p_empresa;
  delete from empresas  where id = p_empresa;   -- o resto sai em cascata
  return c;
end $$;
revoke execute on function public.excluir_dados_empresa(uuid) from public, anon, authenticated;

-- ---------- Rotina diária retomável por empresa ----------
alter table public.empresas add column if not exists rotina_diaria_em date;

-- ---------- Resumo diário por e-mail ----------
-- vazio = padrão do cargo (gerência e diretoria recebem); a pessoa liga/desliga em "Minha conta"
alter table public.gestores add column if not exists resumo_diario boolean;

-- ---------- Índices medidos no teste de carga (10 empresas × 1.000 colaboradores × 5 anos = 600 mil justificativas) ----------
-- As telas já estavam rápidas com os índices existentes; estes aceleram a verificação de saúde (de ~390 ms para poucos ms).
create index if not exists just_email_erro_idx on public.justificativas (email_erro_em) where email_erro is not null and not email_enviado;
create index if not exists just_pergunta_atraso_idx on public.justificativas (pergunta_em) where status = 'aprovado' and not pergunta_enviada;


-- =====================================================================
--  22 · Suporte: conversa, prints/fotos e aba Suporte
-- =====================================================================
-- Quem abriu (para a pessoa acompanhar os próprios chamados no sistema)
alter table public.chamados add column if not exists autor_gestor_id uuid references public.gestores(id) on delete set null;
alter table public.chamados add column if not exists autor_colaborador_id uuid references public.colaboradores(id) on delete set null;
alter table public.chamados add column if not exists ultima_atividade_em timestamptz not null default now();
alter table public.chamados add column if not exists novidade_cliente boolean not null default false;  -- suporte respondeu e o cliente ainda não viu
alter table public.chamados add column if not exists novidade_suporte boolean not null default true;   -- cliente escreveu e o suporte ainda não viu
create index if not exists chamados_autor_gestor on public.chamados (autor_gestor_id, ultima_atividade_em desc);
create index if not exists chamados_autor_colab on public.chamados (autor_colaborador_id, ultima_atividade_em desc);
create index if not exists chamados_empresa on public.chamados (empresa_id, ultima_atividade_em desc);

-- Mensagens (a primeira é a descrição do problema)
create table if not exists public.chamado_mensagens (
  id          uuid primary key default gen_random_uuid(),
  chamado_id  uuid not null references public.chamados(id) on delete cascade,
  autor_tipo  text not null check (autor_tipo in ('cliente','suporte')),
  autor_nome  text,
  texto       text not null,
  criado_em   timestamptz not null default now()
);
create index if not exists chamado_mensagens_chamado on public.chamado_mensagens (chamado_id, criado_em);
alter table public.chamado_mensagens enable row level security;   -- só o servidor acessa

-- Prints e fotos (ficam no bucket privado "suporte"; links temporários)
create table if not exists public.chamado_anexos (
  id          uuid primary key default gen_random_uuid(),
  chamado_id  uuid not null references public.chamados(id) on delete cascade,
  mensagem_id uuid references public.chamado_mensagens(id) on delete cascade,
  caminho     text not null,
  nome        text,
  tipo        text not null,
  tamanho     int not null,
  criado_em   timestamptz not null default now()
);
create index if not exists chamado_anexos_chamado on public.chamado_anexos (chamado_id);
alter table public.chamado_anexos enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('suporte', 'suporte', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Chamados antigos (do script 21): a descrição vira a primeira mensagem e a resposta, a segunda
insert into public.chamado_mensagens (chamado_id, autor_tipo, autor_nome, texto, criado_em)
select c.id, 'cliente', c.nome, c.mensagem, c.criado_em from public.chamados c
where not exists (select 1 from public.chamado_mensagens m where m.chamado_id = c.id);
insert into public.chamado_mensagens (chamado_id, autor_tipo, autor_nome, texto, criado_em)
select c.id, 'suporte', 'Suporte', c.resposta, c.atualizado_em from public.chamados c
where c.resposta is not null and not exists (select 1 from public.chamado_mensagens m where m.chamado_id = c.id and m.autor_tipo = 'suporte');
update public.chamados set novidade_suporte = false where status = 'resolvido';

-- Exclusão da empresa também leva os chamados dela (os arquivos são removidos pelo sistema antes)
create or replace function public.excluir_dados_empresa(p_empresa uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb;
declare v_nome text;
begin
  select nome into v_nome from empresas where id = p_empresa;
  select jsonb_build_object(
    'colaboradores',  (select count(*) from colaboradores  where empresa_id = p_empresa),
    'gestores',       (select count(*) from gestores       where empresa_id = p_empresa),
    'justificativas', (select count(*) from justificativas where empresa_id = p_empresa),
    'aprovacoes',     (select count(*) from aprovacoes     where empresa_id = p_empresa),
    'anexos',         (select count(*) from anexos         where empresa_id = p_empresa),
    'auditoria',      (select count(*) from auditoria      where empresa_id = p_empresa),
    'chamados',       (select count(*) from chamados       where empresa_id = p_empresa)
  ) into c;
  insert into registros_acesso_retidos (empresa_id, empresa_nome, ator_tipo, ator_id, acao, ip, user_agent, criado_em, apagar_em)
  select empresa_id, v_nome, ator_tipo, ator_id, acao, ip, user_agent, criado_em, criado_em + interval '6 months'
  from auditoria where empresa_id = p_empresa and ip is not null and criado_em > now() - interval '6 months';
  c := c || jsonb_build_object('registros_acesso_retidos', (select count(*) from registros_acesso_retidos where empresa_id = p_empresa));
  delete from chamados where empresa_id = p_empresa;
  perform set_config('app.purga', 'on', true);
  delete from auditoria where empresa_id = p_empresa;
  delete from empresas  where id = p_empresa;   -- o resto sai em cascata
  return c;
end $$;
revoke execute on function public.excluir_dados_empresa(uuid) from public, anon, authenticated;

insert into public.versoes_banco (numero) values (22) on conflict do nothing;


-- =====================================================================
--  23 · Contatos comerciais (landing)
-- =====================================================================
create table if not exists public.leads (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  empresa       text not null,
  cargo         text,
  email         text not null,
  telefone      text,
  colaboradores text,
  mensagem      text,
  origem        jsonb,             -- utm_source, utm_campaign, gclid, referrer...
  ip            text,
  status        text not null default 'novo' check (status in ('novo','em_contato','piloto','cliente','descartado')),
  anotacao      text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists leads_status on public.leads (status, criado_em desc);
alter table public.leads enable row level security;   -- só o servidor acessa

insert into public.versoes_banco (numero) values (23) on conflict do nothing;

-- =====================================================================
--  24 · Atraso com horário a informar
-- =====================================================================
alter table public.justificativas add column if not exists horario_a_informar boolean not null default false;
insert into public.versoes_banco (numero) values (24) on conflict do nothing;

-- =====================================================================
--  25 · Horário coerente com o turno
-- =====================================================================
alter table public.justificativas add column if not exists fora_do_turno boolean not null default false;
insert into public.versoes_banco (numero) values (25) on conflict do nothing;

-- =====================================================================
--  26 · O que aconteceu com a batida (esquecimento, hora extra, intervalo)
-- =====================================================================
alter table public.justificativas drop constraint if exists justificativas_tipo_check;
alter table public.justificativas add constraint justificativas_tipo_check check (tipo in
  ('saida_antecipada','chegada_atrasada','chegada_adiantada','falta','intervalo','saida_tardia','saida_expediente','esquecimento'));

alter table public.justificativas add column if not exists situacao text;                 -- a opção escolhida (ex.: esq_volta_intervalo)
alter table public.justificativas add column if not exists hora_fim time;                 -- esquecimento da saída do fim do turno
alter table public.justificativas add column if not exists horario_estimado boolean not null default false;  -- "não lembro o horário"
alter table public.justificativas add column if not exists horario_confirmado_por text;   -- quem confirmou o horário estimado
alter table public.justificativas add column if not exists horario_confirmado_em timestamptz;

alter table public.turnos add column if not exists intervalo_inicio time;                 -- ex.: 11:00 (opcional)

-- Motivos novos
insert into public.motivos (empresa_id, nome, sensivel, exige_anexo, ordem)
select id, 'Esqueci de marcar o ponto', false, false, 9 from public.empresas
on conflict do nothing;
insert into public.motivos (empresa_id, nome, sensivel, exige_anexo, ordem)
select id, 'Relógio de ponto com defeito / sem crachá', false, false, 10 from public.empresas
on conflict do nothing;

create or replace function public.preparar_empresa(p_empresa uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into motivos (empresa_id, nome, sensivel, exige_anexo, ordem) values
    (p_empresa, 'Saúde / consulta médica',        true,  true,  1),
    (p_empresa, 'Saúde de familiar',              true,  false, 2),
    (p_empresa, 'Transporte / trânsito',          false, false, 3),
    (p_empresa, 'Assuntos pessoais / documentos', false, false, 4),
    (p_empresa, 'Estudos / prova',                false, false, 5),
    (p_empresa, 'Problema em casa / emergência',  false, false, 6),
    (p_empresa, 'Luto',                           false, false, 7),
    (p_empresa, 'Hora extra / convocação',        false, false, 8),
    (p_empresa, 'Esqueci de marcar o ponto',      false, false, 9),
    (p_empresa, 'Relógio de ponto com defeito / sem crachá', false, false, 10),
    (p_empresa, 'Outro',                          false, false, 99)
  on conflict do nothing;
  insert into regras_aprovacao (empresa_id, nome, cargos_nivel1)
  select p_empresa, 'Padrão: qualquer liderança acima do colaborador (líder, analista, coordenador, supervisor, gerente ou diretor)',
         array['lider','analista','coordenador','supervisor','gerente','diretoria']
  where not exists (select 1 from regras_aprovacao where empresa_id = p_empresa);
end $$;
revoke execute on function public.preparar_empresa(uuid) from public, anon, authenticated;

-- Relatórios: novos tipos; hora extra (chegada adiantada e saída após o horário) não soma como tempo fora
create or replace function public.rel_agregado(
  p_de date, p_ate date,
  p_setor uuid default null, p_turno uuid default null, p_tipo text default null,
  p_colab uuid default null, p_status text default 'validas', p_area uuid default null
) returns jsonb language sql stable security invoker set search_path = public as $$
  with base as (
    select j.* from justificativas j
    where j.data between p_de and p_ate
      and (p_setor is null or j.setor_id = p_setor)
      and (p_turno is null or j.turno_id = p_turno)
      and (p_area  is null or j.area_id = p_area)
      and (p_tipo  is null or j.tipo = p_tipo)
      and (p_colab is null or j.colaborador_id = p_colab)
      and case p_status
            when 'aprovado' then j.status = 'aprovado'
            when 'todas'    then j.status <> 'cancelado'
            else j.status in ('pendente','aprovado') end
  )
  select jsonb_build_object(
    'total',          (select count(*) from base),
    'colaboradores',  (select count(distinct colaborador_id) from base),
    'minutos',        (select coalesce(sum(minutos), 0) from base where tipo not in ('chegada_adiantada','saida_tardia')),
    'por_tipo',       (select coalesce(jsonb_object_agg(tipo, n), '{}') from (select tipo, count(*) n from base group by tipo) t),
    'por_turno',      (select coalesce(jsonb_agg(jsonb_build_object('id', turno_id, 'nome', nome, 'total', total, 'c', c) order by total desc), '[]')
                       from (select turno_id, max(turno_nome) nome, sum(n)::int total, jsonb_object_agg(tipo, n) c
                             from (select turno_id, turno_nome, tipo, count(*) n from base group by 1,2,3) a
                             group by turno_id) b),
    'por_setor',      (select coalesce(jsonb_agg(jsonb_build_object('id', b.setor_id, 'nome', s.nome, 'total', b.total, 'minutos', b.minutos) order by b.total desc), '[]')
                       from (select setor_id, count(*)::int total, coalesce(sum(minutos) filter (where tipo not in ('chegada_adiantada','saida_tardia')), 0)::int minutos
                             from base group by setor_id) b
                       left join setores s on s.id = b.setor_id),
    'por_area',       (select coalesce(jsonb_agg(jsonb_build_object('id', area_id, 'nome', nome, 'total', total) order by total desc), '[]')
                       from (select area_id, max(area_nome) nome, count(*)::int total from base where area_id is not null group by area_id) x),
    'por_motivo',     (select coalesce(jsonb_agg(jsonb_build_object('nome', categoria, 'n', n) order by n desc, categoria), '[]')
                       from (select categoria, count(*)::int n from base group by categoria) m),
    'por_hora',       (select coalesce(jsonb_object_agg(h, n), '{}')
                       from (select extract(hour from case when tipo in ('chegada_atrasada','chegada_adiantada') then hora_chegada when tipo = 'esquecimento' then coalesce(hora_chegada, hora_saida, hora_retorno, hora_fim) else hora_saida end)::int h,
                                    count(*)::int n
                             from base where tipo <> 'falta' group by 1) x where h is not null),
    'por_dia',        (select coalesce(jsonb_object_agg(d, n), '{}')
                       from (select extract(isodow from data)::int d, count(*)::int n from base group by 1) x),
    'ranking',        (select coalesce(jsonb_agg(r order by (r->>'total')::int desc, r->>'nome'), '[]') from (
                         select jsonb_build_object(
                           'id', colaborador_id,
                           'nome', max(colaborador_nome),
                           'cracha', max(colaborador_cracha),
                           'turno', (array_agg(turno_nome order by data desc))[1],
                           'total', count(*),
                           'minutos', coalesce(sum(minutos) filter (where tipo not in ('chegada_adiantada','saida_tardia')), 0),
                           'ultima', max(data),
                           'c', jsonb_build_object(
                             'saida_antecipada',  count(*) filter (where tipo = 'saida_antecipada'),
                             'chegada_atrasada',  count(*) filter (where tipo = 'chegada_atrasada'),
                             'chegada_adiantada', count(*) filter (where tipo = 'chegada_adiantada'),
                             'intervalo',         count(*) filter (where tipo = 'intervalo'),
                             'saida_tardia',      count(*) filter (where tipo = 'saida_tardia'),
                             'saida_expediente',  count(*) filter (where tipo = 'saida_expediente'),
                             'esquecimento',      count(*) filter (where tipo = 'esquecimento'),
                             'falta',             count(*) filter (where tipo = 'falta'))
                         ) r
                         from base group by colaborador_id
                         order by count(*) desc limit 500) z)
  )
$$;
revoke execute on function public.rel_agregado(date,date,uuid,uuid,text,uuid,text,uuid) from anon;

drop function if exists public.alertas_recorrencia();
create or replace function public.alertas_recorrencia()
returns table (colaborador_id uuid, nome text, cracha text, setor text, area text, turno text, qtd int,
               minutos int, ultima date, tipos jsonb)
language sql stable security invoker set search_path = public as $$
  with cfg as (select recorrencia_qtd q, recorrencia_dias d from empresas where id = public.minha_empresa())
  select j.colaborador_id, max(j.colaborador_nome), max(j.colaborador_cracha), max(s.nome),
         (array_agg(j.area_nome order by j.data desc))[1],
         (array_agg(j.turno_nome order by j.data desc))[1],
         count(*)::int,
         coalesce(sum(j.minutos) filter (where j.tipo not in ('chegada_adiantada','saida_tardia')), 0)::int,
         max(j.data),
         jsonb_build_object(
           'saida_antecipada',  count(*) filter (where j.tipo = 'saida_antecipada'),
           'chegada_atrasada',  count(*) filter (where j.tipo = 'chegada_atrasada'),
           'chegada_adiantada', count(*) filter (where j.tipo = 'chegada_adiantada'),
           'intervalo',         count(*) filter (where j.tipo = 'intervalo'),
                             'saida_tardia',      count(*) filter (where j.tipo = 'saida_tardia'),
                             'saida_expediente',  count(*) filter (where j.tipo = 'saida_expediente'),
                             'esquecimento',      count(*) filter (where j.tipo = 'esquecimento'),
           'falta',             count(*) filter (where j.tipo = 'falta'))
  from justificativas j
  join setores s on s.id = j.setor_id
  cross join cfg
  where j.status in ('pendente','aprovado')
    and j.data >= current_date - cfg.d
  group by j.colaborador_id, cfg.q
  having count(*) >= cfg.q
  order by count(*) desc
$$;
revoke execute on function public.alertas_recorrencia() from anon;

create or replace function public.rel_mensal(p_meses int default 12, p_setor uuid default null)
returns table (mes date, setor_id uuid, setor text, total int, minutos int, colaboradores int)
language sql stable security invoker set search_path = public as $$
  select date_trunc('month', j.data)::date, j.setor_id, s.nome,
         count(*)::int,
         coalesce(sum(j.minutos) filter (where j.tipo not in ('chegada_adiantada','saida_tardia')), 0)::int,
         count(distinct j.colaborador_id)::int
  from justificativas j left join setores s on s.id = j.setor_id
  where j.data >= (date_trunc('month', current_date) - make_interval(months => greatest(p_meses, 1) - 1))::date
    and j.status in ('pendente','aprovado')
    and (p_setor is null or j.setor_id = p_setor)
  group by 1, 2, 3
  order by 1, 3
$$;

insert into public.versoes_banco (numero) values (26) on conflict do nothing;

-- =====================================================================
--  27 · Recusa formalizada ao DP
-- =====================================================================
alter table public.empresas add column if not exists recusa_ao_dp boolean not null default true;
alter table public.justificativas add column if not exists recusa_obs_interna text;
alter table public.justificativas drop constraint if exists just_email_extra_ck;
alter table public.justificativas add constraint just_email_extra_ck
  check (email_extra_pendente is null or email_extra_pendente in ('cancelamento','retificacao','recusa'));
insert into public.versoes_banco (numero) values (27) on conflict do nothing;

-- =====================================================================
--  28 · Última movimentação
-- =====================================================================
alter table public.justificativas add column if not exists atualizado_em timestamptz;

update public.justificativas
   set atualizado_em = greatest(criado_em, decidido_em, confirmado_em, email_oficial_em, horario_confirmado_em, previsto_enviado_em, escalado_em)
 where atualizado_em is null;

alter table public.justificativas alter column atualizado_em set default now();
alter table public.justificativas alter column atualizado_em set not null;
create index if not exists just_atualizado_idx on public.justificativas (empresa_id, atualizado_em desc);

create or replace function public.just_movimentacao()
returns trigger language plpgsql as $$
begin
  if (new.status, new.nivel_atual, new.confirmacao, new.declaracao, new.email_enviado, new.email_extra_pendente, new.email_erro,
      new.hora_chegada, new.hora_saida, new.hora_retorno, new.hora_fim, new.ajuste_horario, new.escalado_em, new.previsto_enviado_em)
     is distinct from
     (old.status, old.nivel_atual, old.confirmacao, old.declaracao, old.email_enviado, old.email_extra_pendente, old.email_erro,
      old.hora_chegada, old.hora_saida, old.hora_retorno, old.hora_fim, old.ajuste_horario, old.escalado_em, old.previsto_enviado_em) then
    new.atualizado_em := now();
  end if;
  return new;
end $$;
drop trigger if exists just_movimentacao on public.justificativas;
create trigger just_movimentacao before update on public.justificativas
  for each row execute function public.just_movimentacao();

insert into public.versoes_banco (numero) values (28) on conflict do nothing;

-- =====================================================================
--  29 · Forma de envio de e-mail por empresa
-- =====================================================================
create table if not exists public.empresas_email (
  empresa_id         uuid primary key references public.empresas(id) on delete cascade,
  modo               text not null default 'resend' check (modo in ('resend','smtp')),
  remetente          text,              -- resend: endereço do domínio verificado (vazio = padrão da plataforma)
  nome_remetente     text,              -- nome que aparece (vazio = "Empresa · Justificativas")
  smtp_host          text,
  smtp_porta         int default 587,
  smtp_seguro        boolean not null default false,  -- true = SSL direto (porta 465); false = STARTTLS (587)
  smtp_usuario       text,
  smtp_senha_cifrada text,
  testado_em         timestamptz,
  teste_ok           boolean,
  ultimo_erro        text,
  atualizado_em      timestamptz not null default now()
);
alter table public.empresas_email enable row level security;   -- sem políticas: só o servidor acessa
revoke all on public.empresas_email from anon, authenticated;

insert into public.versoes_banco (numero) values (29) on conflict do nothing;

-- =====================================================================
--  30 · Logo enviada como imagem
-- =====================================================================
create table if not exists public.empresas_logo (
  empresa_id    uuid primary key references public.empresas(id) on delete cascade,
  mime          text not null check (mime in ('image/png','image/jpeg','image/webp')),
  dados         text not null,          -- base64
  atualizado_em timestamptz not null default now()
);
alter table public.empresas_logo enable row level security;   -- sem políticas: só o servidor acessa
revoke all on public.empresas_logo from anon, authenticated;

insert into public.versoes_banco (numero) values (30) on conflict do nothing;

-- =====================================================================
--  31 · Envio pelo Microsoft Graph
-- =====================================================================
alter table public.empresas_email add column if not exists graph_tenant text;             -- ID do diretório (locatário)
alter table public.empresas_email add column if not exists graph_client_id text;          -- ID do aplicativo (cliente)
alter table public.empresas_email add column if not exists graph_segredo_cifrado text;    -- segredo do cliente, cifrado
alter table public.empresas_email add column if not exists graph_remetente text;          -- caixa que envia (ex.: rh@empresa.com.br)

alter table public.empresas_email drop constraint if exists empresas_email_modo_check;
alter table public.empresas_email add constraint empresas_email_modo_check check (modo in ('resend','smtp','graph'));

insert into public.versoes_banco (numero) values (31) on conflict do nothing;

-- =====================================================================
--  PRIMEIRA EMPRESA E ADMINISTRADOR  ·  EDITE AQUI
-- =====================================================================
do $$
declare
  -- >>>>>>>>>>>>>>>>>>>>>>>  TROQUE ESTES DADOS  <<<<<<<<<<<<<<<<<<<<<<<
  v_empresa      text := 'Minha Empresa';            -- nome que aparece no app
  v_apelido      text := 'minha-empresa';            -- vai no link: /e/minha-empresa (minúsculas, números e hífen)
  v_email_rh     text := 'rh@minhaempresa.com.br';   -- recebe as justificativas aprovadas
  v_admin_nome   text := 'Seu Nome';
  v_admin_email  text := 'seu.email@minhaempresa.com.br';
  v_fuso         text := 'America/Cuiaba';
  -- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>><<<<<<<<<<<<<<<<<<<<<<<<<<<<<
  v_id uuid;
begin
  select id into v_id from public.empresas where slug = v_apelido;
  if v_id is null then
    insert into public.empresas (nome, slug, email_destino_padrao, fuso)
    values (v_empresa, v_apelido, v_email_rh, v_fuso)
    returning id into v_id;
    raise notice 'Empresa criada: % (link /e/%)', v_empresa, v_apelido;
  else
    raise notice 'Empresa % já existia — mantida.', v_apelido;
  end if;

  perform public.preparar_empresa(v_id);   -- motivos padrão + regra de aprovação padrão

  if not exists (select 1 from public.gestores where lower(email) = lower(v_admin_email)) then
    insert into public.gestores (empresa_id, nome, email, cargo)
    values (v_id, v_admin_nome, lower(v_admin_email), 'admin');
    raise notice 'Administrador cadastrado: %. Agora crie o login dele em Authentication > Users.', v_admin_email;
  end if;
end $$;

-- Conferência rápida (deve mostrar a empresa, 11 motivos e o administrador)
select e.nome as empresa, e.slug as apelido,
       (select count(*) from public.motivos m where m.empresa_id = e.id) as motivos,
       (select string_agg(g.email || ' (' || g.cargo || ')', ', ') from public.gestores g where g.empresa_id = e.id) as gestao
from public.empresas e order by e.criado_em;
