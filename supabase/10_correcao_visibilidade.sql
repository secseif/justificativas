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

-- Conferência: justificativas pendentes ainda sem área (deve ficar vazio, ou só setores sem áreas)
select j.colaborador_nome, s.nome as setor, j.data, j.tipo
from public.justificativas j join public.setores s on s.id = j.setor_id
where j.status = 'pendente' and j.area_id is null
  and exists (select 1 from public.areas a where a.setor_id = j.setor_id);
