-- =====================================================================
--  SETOR "Produção - Biodiesel"
--  Move colaboradores e gestores que estão em "A definir" para o setor
--  Produção - Biodiesel (inclusive histórico de justificativas).
--  Supabase > SQL Editor > New query > cole tudo > RUN. Pode rodar de novo.
-- =====================================================================
do $$
declare
  v_apelido   text := 'minha-empresa';          -- apelido da empresa (o mesmo do instalar_tudo.sql)
  v_novo_nome text := 'Produção - Biodiesel';
  v_empresa uuid; v_antigo uuid; v_novo uuid;
begin
  select id into v_empresa from public.empresas where slug = v_apelido;
  if v_empresa is null then select id into v_empresa from public.empresas order by criado_em limit 1; end if;
  if v_empresa is null then raise exception 'Nenhuma empresa encontrada.'; end if;

  select id into v_antigo from public.setores where empresa_id = v_empresa and nome = 'A definir';
  select id into v_novo   from public.setores where empresa_id = v_empresa and nome = v_novo_nome;

  if v_novo is null and v_antigo is not null then
    -- renomeia: tudo que estava em "A definir" passa a ser Produção - Biodiesel
    update public.setores set nome = v_novo_nome, ativo = true where id = v_antigo;
    raise notice 'Setor "A definir" renomeado para "%".', v_novo_nome;
  else
    if v_novo is null then
      insert into public.setores (empresa_id, nome) values (v_empresa, v_novo_nome) returning id into v_novo;
    end if;
    if v_antigo is not null then
      update public.colaboradores  set setor_id = v_novo where setor_id = v_antigo;
      update public.justificativas set setor_id = v_novo where setor_id = v_antigo;
      update public.gestor_escopos e set setor_id = v_novo
        where e.setor_id = v_antigo
          and not exists (select 1 from public.gestor_escopos x
                          where x.gestor_id = e.gestor_id and x.setor_id = v_novo
                            and x.turno_id is not distinct from e.turno_id);
      delete from public.gestor_escopos where setor_id = v_antigo;
      update public.setores set ativo = false where id = v_antigo;
      raise notice 'Colaboradores e gestores movidos de "A definir" para "%".', v_novo_nome;
    end if;
  end if;
end $$;

-- Conferência
select 'colaboradores' as tipo, s.nome as setor, count(*) as qtd
from public.colaboradores c join public.setores s on s.id = c.setor_id group by s.nome
union all
select 'gestores (' || g.cargo || ')', s.nome, count(*)
from public.gestor_escopos e join public.gestores g on g.id = e.gestor_id join public.setores s on s.id = e.setor_id
group by g.cargo, s.nome
order by 1;
