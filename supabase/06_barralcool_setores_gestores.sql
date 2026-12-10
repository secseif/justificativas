-- =====================================================================
--  BARRALCOOL · SETORES, ÁREAS E GESTÃO DO BIODIESEL
--  Rode DEPOIS do 05_setores_areas_autocadastro.sql. Pode rodar de novo.
-- =====================================================================
do $$
declare
  v_apelido text := 'minha-empresa';     -- apelido da empresa
  v_empresa uuid; v_bio uuid; v_prod uuid; v_antigo uuid; n int;
  v_setores text[] := array[
    'Elétrica Industrial','Instrumentação','Caldeiraria','Mecânica Industrial','Refrigeração','Obra Civil',
    'RH','DP','Compras','Contabilidade','TI','Faturamento','Balança','SEDOC','Laboratório Industrial',
    'Ambiental','Agrícola','Financeiro','Almoxarifado Industrial','Almoxarifado Agrícola','Biodiesel',
    'Segurança do Trabalho','Portaria','Ambulatório','UAM','Moenda','Evaporação','Destilaria','Armazém',
    'Carregamento de Etanol','Fábrica de Açúcar'];
  -- nome                              e-mail de login                          cargo         área
  v_gestao text[][] := array[
    ['Bernardo Schunke Franca',        'bernardo.franca@barralcool.com.br',     'supervisor', 'Produção'],
    ['Mariolan Rodrigues',             'mariolan.rodrigues@barralcool.com.br',  'lider',      'Produção'],
    ['Marco Antonio da Costa Junior',  'marco.junior@barralcool.com.br',        'lider',      'Produção'],
    ['Marcos Cesar da Silva Almeida',  'marcos.almeida@barralcool.com.br',      'lider',      'Produção'],
    ['Eliton da Silva Pereira',        'eliton.pereira@barralcool.com.br',      'analista',   'Produção']];
  v_s text; i int; v_g uuid; v_area uuid;
begin
  select id into v_empresa from public.empresas where slug = v_apelido;
  if v_empresa is null then select id into v_empresa from public.empresas order by criado_em limit 1; end if;
  if v_empresa is null then raise exception 'Nenhuma empresa encontrada.'; end if;

  -- 1) Setores
  foreach v_s in array v_setores loop
    insert into public.setores (empresa_id, nome) values (v_empresa, v_s) on conflict (empresa_id, nome) do update set ativo = true;
  end loop;
  select id into v_bio from public.setores where empresa_id = v_empresa and nome = 'Biodiesel';

  -- 2) Áreas do Biodiesel
  insert into public.areas (empresa_id, setor_id, nome) values
    (v_empresa, v_bio, 'Produção'), (v_empresa, v_bio, 'Laboratório'), (v_empresa, v_bio, 'Carregamento')
  on conflict (setor_id, nome) do nothing;
  select id into v_prod from public.areas where setor_id = v_bio and nome = 'Produção';

  -- 3) Quem estava em "Produção - Biodiesel" ou "A definir" vai para Biodiesel > Produção
  for v_antigo in select id from public.setores where empresa_id = v_empresa and nome in ('Produção - Biodiesel', 'A definir') loop
    update public.colaboradores  set setor_id = v_bio, area_id = v_prod where setor_id = v_antigo;
    get diagnostics n = row_count;
    update public.justificativas set setor_id = v_bio, area_id = v_prod, area_nome = 'Produção' where setor_id = v_antigo;
    delete from public.gestor_escopos where setor_id = v_antigo;
    update public.setores set ativo = false where id = v_antigo;
    raise notice '% colaboradores movidos para Biodiesel > Produção.', n;
  end loop;

  -- 4) Gestão do Biodiesel
  for i in 1 .. array_length(v_gestao, 1) loop
    select id into v_g from public.gestores
     where empresa_id = v_empresa
       and (lower(email) = lower(v_gestao[i][2]) or lower(nome) = lower(v_gestao[i][1]))
     order by (lower(email) = lower(v_gestao[i][2])) desc limit 1;
    if v_g is null then
      raise notice 'NÃO ENCONTRADO na gestão: % (rode antes o criar_logins_gestao.sql)', v_gestao[i][1];
      continue;
    end if;
    select id into v_area from public.areas where setor_id = v_bio and nome = v_gestao[i][4];
    update public.gestores set cargo = v_gestao[i][3], ativo = true where id = v_g and cargo <> 'admin';
    delete from public.gestor_escopos where gestor_id = v_g;
    insert into public.gestor_escopos (gestor_id, setor_id, area_id, turno_id) values (v_g, v_bio, v_area, null);
    raise notice '% → % · Biodiesel > %', v_gestao[i][1], v_gestao[i][3], v_gestao[i][4];
  end loop;
end $$;

-- Conferência: gestão
select g.nome, g.cargo, s.nome as setor, coalesce(a.nome, '(todas)') as area, coalesce(t.nome, '(todos)') as turno
from public.gestores g
join public.gestor_escopos e on e.gestor_id = g.id
join public.setores s on s.id = e.setor_id
left join public.areas a on a.id = e.area_id
left join public.turnos t on t.id = e.turno_id
order by g.cargo desc, g.nome;

-- Conferência: colaboradores por setor/área
select s.nome as setor, coalesce(a.nome, '-') as area, count(*) as colaboradores
from public.colaboradores c join public.setores s on s.id = c.setor_id left join public.areas a on a.id = c.area_id
group by 1, 2 order by 1, 2;

-- Código da empresa para o autocadastro (divulgue para os colaboradores)
select nome, slug as apelido, codigo_cadastro from public.empresas;
