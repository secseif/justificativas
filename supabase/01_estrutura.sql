-- =====================================================================
--  JUSTIFICATIVAS · 01 · ESTRUTURA
--  Rode os arquivos na ordem: 01, 02, 03 (e 04 opcional) no SQL Editor.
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
  id         uuid primary key default gen_random_uuid(),
  gestor_id  uuid not null references public.gestores(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  criado_em  timestamptz not null default now()
);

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
