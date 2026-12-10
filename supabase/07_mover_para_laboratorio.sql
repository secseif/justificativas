-- =====================================================================
--  MOVE 5 COLABORADORES PARA BIODIESEL › LABORATÓRIO
--  Supabase > SQL Editor > New query > cole tudo > RUN
--  (Localiza pelo crachá. Pode rodar de novo sem problema.)
-- =====================================================================
do $$
declare
  v_apelido text := 'minha-empresa';
  v_crachas text[] := array[
    '139555',   -- Camila Vitória
    '130163',   -- Joana Renata Santos Veloso
    '136025',   -- Rubens Faxo
    '137418',   -- Luiz Carlos Silva Pereira de Souza
    '138915'    -- Ingrid Luana
  ];
  v_empresa uuid; v_bio uuid; v_lab uuid; n int; p int;
begin
  select id into v_empresa from public.empresas where slug = v_apelido;
  if v_empresa is null then select id into v_empresa from public.empresas order by criado_em limit 1; end if;

  select id into v_bio from public.setores where empresa_id = v_empresa and nome = 'Biodiesel';
  if v_bio is null then raise exception 'Setor Biodiesel não encontrado. Rode antes o 06_barralcool_setores_gestores.sql.'; end if;

  insert into public.areas (empresa_id, setor_id, nome) values (v_empresa, v_bio, 'Laboratório')
  on conflict (setor_id, nome) do update set ativo = true;
  select id into v_lab from public.areas where setor_id = v_bio and nome = 'Laboratório';

  update public.colaboradores
     set setor_id = v_bio, area_id = v_lab, atualizado_em = now()
   where empresa_id = v_empresa and cracha = any (v_crachas);
  get diagnostics n = row_count;

  -- Justificativas ainda pendentes passam para a liderança do Laboratório.
  -- (As já decididas continuam no histórico com a área da época.)
  update public.justificativas
     set setor_id = v_bio, area_id = v_lab, area_nome = 'Laboratório'
   where empresa_id = v_empresa and status = 'pendente'
     and colaborador_id in (select id from public.colaboradores where empresa_id = v_empresa and cracha = any (v_crachas));
  get diagnostics p = row_count;

  raise notice '% colaboradores movidos para Biodiesel › Laboratório (% justificativas pendentes acompanharam).', n, p;
  if n < array_length(v_crachas, 1) then
    raise notice 'ATENÇÃO: algum crachá da lista não foi encontrado. Confira a tabela abaixo.';
  end if;
end $$;

-- Conferência
select c.cracha, c.nome, s.nome as setor, coalesce(a.nome, '-') as area
from public.colaboradores c
join public.setores s on s.id = c.setor_id
left join public.areas a on a.id = c.area_id
where c.cracha in ('139555', '130163', '136025', '137418', '138915')
order by c.nome;
