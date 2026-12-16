-- Centro de notificações (sininho) para gestores e colaboradores.
-- Cada aviso enviado (nova justificativa, confirmar, aprovada, recusada, lembrete, registrada)
-- também fica guardado aqui, para a pessoa reabrir e marcar como lido.

create table if not exists public.notificacoes (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  colaborador_id   uuid references public.colaboradores(id) on delete cascade,
  gestor_id        uuid references public.gestores(id) on delete cascade,
  tipo             text not null,
  titulo           text not null,
  corpo            text,
  url              text,
  justificativa_id uuid references public.justificativas(id) on delete set null,
  lida             boolean not null default false,
  criado_em        timestamptz not null default now(),
  constraint notif_destino check (colaborador_id is not null or gestor_id is not null)
);

create index if not exists ix_notif_colab  on public.notificacoes (colaborador_id, criado_em desc) where colaborador_id is not null;
create index if not exists ix_notif_gestor on public.notificacoes (gestor_id, criado_em desc)      where gestor_id is not null;

-- Acesso só pelo servidor (as telas leem por API com service role). Nega acesso direto do navegador.
alter table public.notificacoes enable row level security;
