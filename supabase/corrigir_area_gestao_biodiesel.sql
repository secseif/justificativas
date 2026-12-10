-- =====================================================================
--  CORREÇÃO · devolve a gestão do Biodiesel para a área certa
--  (depois de rodar por engano o criar_logins_gestao.sql antigo)
--  Supabase > SQL Editor > cole tudo > RUN. Pode rodar de novo.
-- =====================================================================
do $$
declare
  v_empresa uuid := (select id from public.empresas where slug = 'barralcool');
  v_bio uuid; v_g uuid; v_email text; n int;
  v_emails text[] := array[
    'bernardo.franca@barralcool.com.br', 'eliton.pereira@barralcool.com.br', 'mariolan.rodrigues@barralcool.com.br',
    'marco.junior@barralcool.com.br', 'marcos.almeida@barralcool.com.br'];
begin
  if v_empresa is null then select id into v_empresa from public.empresas order by criado_em limit 1; end if;
  select id into v_bio from public.setores where empresa_id = v_empresa and nome = 'Biodiesel';
  if v_bio is null then raise exception 'Setor Biodiesel não encontrado.'; end if;

  foreach v_email in array v_emails loop
    select id into v_g from public.gestores where empresa_id = v_empresa and lower(email) = v_email;
    if v_g is null then raise notice 'Não encontrado: %', v_email; continue; end if;
    delete from public.gestor_escopos where gestor_id = v_g;
    insert into public.gestor_escopos (gestor_id, setor_id, area_id, turno_id) values (v_g, v_bio, null, null);
    raise notice 'OK: % → Biodiesel (todas as áreas e turnos)', v_email;
  end loop;

  -- O setor antigo "Produção - Biodiesel" não é usado: move o que houver para Biodiesel e desativa
  update public.colaboradores  set setor_id = v_bio where setor_id in (select id from public.setores where empresa_id = v_empresa and nome = 'Produção - Biodiesel');
  update public.justificativas set setor_id = v_bio where setor_id in (select id from public.setores where empresa_id = v_empresa and nome = 'Produção - Biodiesel');
  delete from public.gestor_escopos where setor_id in (select id from public.setores where empresa_id = v_empresa and nome = 'Produção - Biodiesel');
  update public.setores set ativo = false where empresa_id = v_empresa and nome = 'Produção - Biodiesel';
end $$;

-- Conferência: quem vê o quê
select g.nome, g.cargo, g.cracha, s.nome as setor, coalesce(a.nome, '(todas)') as area, coalesce(t.nome, '(todos)') as turno
from public.gestores g
join public.gestor_escopos e on e.gestor_id = g.id
join public.setores s on s.id = e.setor_id
left join public.areas a on a.id = e.area_id
left join public.turnos t on t.id = e.turno_id
where g.empresa_id = (select id from public.empresas where slug = 'barralcool')
order by g.cargo desc, g.nome;

-- Conferência: pendências e em que setor estão
select j.colaborador_nome, j.data, j.tipo, s.nome as setor, j.area_nome, j.status
from public.justificativas j join public.setores s on s.id = j.setor_id
where j.empresa_id = (select id from public.empresas where slug = 'barralcool') and j.status = 'pendente'
order by j.criado_em desc;
