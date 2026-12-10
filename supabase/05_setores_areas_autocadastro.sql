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
