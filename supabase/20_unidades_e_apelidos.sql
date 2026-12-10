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

-- Barralcool: troca o apelido de exemplo pelo nome da empresa
do $$ begin
  if exists (select 1 from public.empresas where slug = 'minha-empresa' and nome ilike '%barralcool%')
     and not exists (select 1 from public.empresas where slug = 'barralcool') then
    perform public.trocar_apelido_empresa('minha-empresa', 'barralcool');
  end if;
end $$;

notify pgrst, 'reload schema';

select e.nome, e.slug as apelido, (select count(*) from public.unidades u where u.empresa_id = e.id) as unidades
from public.empresas e order by e.nome;
