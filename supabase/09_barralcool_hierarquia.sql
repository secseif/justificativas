-- =====================================================================
--  BARRALCOOL · GESTÃO DO BIODIESEL
--  1) Liga cada gestor ao próprio crachá (para a regra de hierarquia)
--  2) Líderes, analista e supervisor passam a cobrir o Biodiesel inteiro
--     (Produção, Laboratório e Carregamento, todos os turnos)
--  Rode DEPOIS do 08_hierarquia_aprovacao.sql. Pode rodar de novo.
-- =====================================================================
do $$
declare
  v_apelido text := 'minha-empresa';
  -- e-mail de login                          crachá
  v_gestao text[][] := array[
    ['bernardo.franca@barralcool.com.br',      '133516'],
    ['eliton.pereira@barralcool.com.br',       '131337'],
    ['mariolan.rodrigues@barralcool.com.br',   '136669'],
    ['marco.junior@barralcool.com.br',         '135355'],
    ['marcos.almeida@barralcool.com.br',       '138356']];
  v_empresa uuid; v_bio uuid; v_g uuid; i int;
begin
  select id into v_empresa from public.empresas where slug = v_apelido;
  if v_empresa is null then select id into v_empresa from public.empresas order by criado_em limit 1; end if;
  select id into v_bio from public.setores where empresa_id = v_empresa and nome = 'Biodiesel';
  if v_bio is null then raise exception 'Setor Biodiesel não encontrado. Rode antes o 06.'; end if;

  for i in 1 .. array_length(v_gestao, 1) loop
    select id into v_g from public.gestores where empresa_id = v_empresa and lower(email) = v_gestao[i][1];
    if v_g is null then
      raise notice 'NÃO ENCONTRADO: %', v_gestao[i][1];
      continue;
    end if;
    update public.gestores set cracha = null where empresa_id = v_empresa and cracha = v_gestao[i][2] and id <> v_g;
    update public.gestores set cracha = v_gestao[i][2] where id = v_g;
    delete from public.gestor_escopos where gestor_id = v_g;
    insert into public.gestor_escopos (gestor_id, setor_id, area_id, turno_id) values (v_g, v_bio, null, null);
    raise notice '% → crachá %, Biodiesel (todas as áreas)', v_gestao[i][1], v_gestao[i][2];
  end loop;

  -- Justificativas pendentes já registradas por gestores passam a seguir a hierarquia
  update public.justificativas j
     set solicitante_cargo = g.cargo,
         solicitante_nivel = case g.cargo when 'lider' then 1 when 'analista' then 2 when 'coordenador' then 3 when 'supervisor' then 4 when 'gerente' then 5 else 6 end,
         cargos_nivel1 = case g.cargo
                           when 'lider'       then array['analista','coordenador','supervisor','gerente','diretoria']
                           when 'analista'    then array['coordenador','supervisor','gerente','diretoria']
                           when 'coordenador' then array['supervisor','gerente','diretoria']
                           when 'supervisor'  then array['gerente','diretoria']
                           else array['diretoria'] end,
         cargos_nivel2 = null, niveis_exigidos = 1
    from public.gestores g
   where j.empresa_id = v_empresa and j.status = 'pendente'
     and g.empresa_id = v_empresa and g.cracha = j.colaborador_cracha and g.ativo
     and g.cargo in ('lider','analista','coordenador','supervisor','gerente');
end $$;

-- Conferência
select g.nome, g.cargo, g.cracha, s.nome as setor, coalesce(a.nome, '(todas)') as area, coalesce(t.nome, '(todos)') as turno
from public.gestores g
join public.gestor_escopos e on e.gestor_id = g.id
join public.setores s on s.id = e.setor_id
left join public.areas a on a.id = e.area_id
left join public.turnos t on t.id = e.turno_id
where g.email like '%@barralcool.com.br'
order by g.cargo desc, g.nome;
