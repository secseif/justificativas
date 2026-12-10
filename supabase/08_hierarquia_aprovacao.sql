-- =====================================================================
--  JUSTIFICATIVAS · 08 · HIERARQUIA DE APROVAÇÃO
--  Quando quem registra a justificativa também é gestor:
--    Líder < Analista < Coordenador < Supervisor < Gerente < Diretor
--    só quem está acima vê e aprova (ver também o 14)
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
  select coalesce(max(case g.cargo when 'lider' then 1 when 'analista' then 2 when 'coordenador' then 3
                                   when 'supervisor' then 4 when 'gerente' then 5 when 'diretoria' then 6 else 9 end), 0)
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
        (select public.meu_nivel()) > solicitante_nivel
        and colaborador_cracha is distinct from (select public.meu_cracha())
      )
    )
  );
