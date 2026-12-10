-- =====================================================================
--  DIAGNÓSTICO: quem da gestão enxerga as justificativas pendentes?
--  Supabase > SQL Editor > New query > cole tudo > RUN  (não altera nada)
-- =====================================================================
create temp table if not exists diag (ordem int, item text, resultado text);
truncate diag;

do $$
declare
  g record; n int; tem08 boolean; tem05 boolean;
begin
  -- 1) Quais scripts já foram rodados
  tem05 := to_regclass('public.areas') is not null;
  tem08 := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'justificativas' and column_name = 'solicitante_nivel');
  insert into diag values (1, 'Script 05 (áreas) rodado?', case when tem05 then 'sim' else 'NÃO' end);
  insert into diag values (2, 'Script 08 (hierarquia) rodado?', case when tem08 then 'sim' else 'NÃO' end);
  insert into diag values (3, 'Gestores com crachá ligado (script 09)', (select count(*)::text from public.gestores where cracha is not null)) ;

  -- 2) Pendentes existentes
  insert into diag
  select 10, 'Pendente: ' || j.colaborador_nome || ' · ' || j.tipo || ' · ' || to_char(j.data, 'DD/MM'),
         'setor=' || coalesce(s.nome, '?') || ' | área=' || coalesce(a.nome, '(sem área)') || ' | turno=' || j.turno_nome
         || ' | aprovam=' || array_to_string(j.cargos_nivel1, ',')
         || case when tem08 then ' | registrado por=' || coalesce((to_jsonb(j) ->> 'solicitante_cargo'), 'colaborador') else '' end
  from public.justificativas j
  join public.setores s on s.id = j.setor_id
  left join public.areas a on a.id = j.area_id
  where j.status = 'pendente'
  order by j.criado_em desc limit 10;

  -- 3) O que cada gestor enxerga (simula o login dele, com a mesma regra do app)
  for g in select id, nome, cargo, email, ativo from public.gestores order by cargo, nome loop
    perform set_config('request.jwt.claims', json_build_object('email', g.email, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into n from public.justificativas where status = 'pendente';
    perform set_config('role', 'postgres', true);
    insert into diag values (20, g.nome || ' (' || g.cargo || case when g.ativo then '' else ', INATIVO' end || ')',
      'vê ' || n || ' pendente(s) · atua em: ' || coalesce((
        select string_agg(s.nome || coalesce(' › ' || a.nome, ' (todas as áreas)') || coalesce(' · ' || t.nome, ''), '; ')
        from public.gestor_escopos e join public.setores s on s.id = e.setor_id
        left join public.areas a on a.id = e.area_id left join public.turnos t on t.id = e.turno_id
        where e.gestor_id = g.id), case when g.cargo in ('rh','diretoria','admin') then 'empresa inteira' else 'NENHUMA ÁREA' end));
  end loop;
end $$;

select item, resultado from diag order by ordem, item;
