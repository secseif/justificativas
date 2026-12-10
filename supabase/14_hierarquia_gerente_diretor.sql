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

-- 4) Pendentes registradas por gestores: recalcula o nível e quem aprova
update public.justificativas j
   set solicitante_cargo = g.cargo,
       solicitante_nivel = public.nivel_do_cargo(g.cargo),
       cargos_nivel1 = (
         select coalesce(array_agg(c order by public.nivel_do_cargo(c)), '{}')
         from unnest(array['lider','analista','coordenador','supervisor','gerente','diretoria']) c
         where public.nivel_do_cargo(c) > public.nivel_do_cargo(g.cargo)
       ),
       cargos_nivel2 = null, niveis_exigidos = 1, nivel_atual = 1
  from public.gestores g
 where j.status = 'pendente'
   and g.empresa_id = j.empresa_id and g.cracha = j.colaborador_cracha and g.ativo
   and g.cargo in ('lider','analista','coordenador','supervisor','gerente','diretoria');

-- Sem ninguém acima cobrindo a área (ex.: não há gerente cadastrado): RH e administração também decidem
update public.justificativas j
   set cargos_nivel1 = j.cargos_nivel1 || array['rh','admin']
 where j.status = 'pendente' and j.solicitante_nivel > 0
   and not (j.cargos_nivel1 && array['rh','admin'])
   and not exists (
     select 1 from public.gestores g
     where g.empresa_id = j.empresa_id and g.ativo and g.cargo = any (j.cargos_nivel1)
       and (
         (g.cargo in ('diretoria') and not exists (select 1 from public.gestor_escopos x where x.gestor_id = g.id))
         or exists (select 1 from public.gestor_escopos e where e.gestor_id = g.id and e.setor_id = j.setor_id
                    and (e.area_id is null or j.area_id is null or e.area_id = j.area_id)
                    and (e.turno_id is null or e.turno_id = j.turno_id))
       )
   );

-- Conferência
select colaborador_nome, solicitante_cargo, array_to_string(cargos_nivel1, ', ') as quem_aprova
from public.justificativas where status = 'pendente' and solicitante_nivel > 0 order by criado_em;
