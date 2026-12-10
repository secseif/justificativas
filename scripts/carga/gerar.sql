-- =====================================================================
-- Teste de carga · gera empresas sintéticas do tamanho de uma planta grande.
-- USE SÓ EM BANCO DE TESTE (nunca no Supabase de produção).
--   psql "$PGURL" -v empresas=10 -v colabs=1000 -v gestores=100 -v anos=5 -v por_ano=12 -f scripts/carga/gerar.sql
-- Padrão: 10 empresas × 1.000 colaboradores × 100 gestores × 5 anos × 12 justificativas/ano
--         = 600 mil justificativas, 510 mil aprovações, 1,2 milhão de linhas de auditoria.
-- Remover: select public.excluir_dados_empresa(id) from empresas where slug like 'carga-%';
-- =====================================================================
\set ON_ERROR_STOP 1
\if :{?empresas} \else \set empresas 10 \endif
\if :{?colabs} \else \set colabs 1000 \endif
\if :{?gestores} \else \set gestores 100 \endif
\if :{?anos} \else \set anos 5 \endif
\if :{?por_ano} \else \set por_ano 12 \endif

select set_config('carga.empresas', :'empresas', false), set_config('carga.colabs', :'colabs', false),
       set_config('carga.gestores', :'gestores', false), set_config('carga.anos', :'anos', false),
       set_config('carga.por_ano', :'por_ano', false);

do $$
declare
  n_emp int := current_setting('carga.empresas')::int;
  n_col int := current_setting('carga.colabs')::int;
  n_ges int := current_setting('carga.gestores')::int;
  n_anos int := current_setting('carga.anos')::int;
  n_ano int := current_setting('carga.por_ano')::int;
  n_set int := 20;
  e int; v_emp uuid; t0 timestamptz;
begin
  perform setseed(0.42);
  for e in 1..n_emp loop
    t0 := clock_timestamp();
    if exists (select 1 from empresas where slug = 'carga-' || e) then continue; end if;
    insert into empresas (nome, slug, email_destino_padrao, fuso) values ('Carga ' || e, 'carga-' || e, 'rh@carga' || e || '.test', 'America/Cuiaba') returning id into v_emp;
    perform preparar_empresa(v_emp);

    insert into setores (empresa_id, nome, ativo) select v_emp, 'Setor ' || lpad(g.n::text, 2, '0'), true from generate_series(1, n_set) g(n);
    insert into turnos (empresa_id, nome, inicio, fim) values (v_emp, '1º Turno', '06:00', '14:00'), (v_emp, '2º Turno', '14:00', '22:00'), (v_emp, '3º Turno', '22:00', '06:00');
    insert into areas (empresa_id, setor_id, nome, ativo) select v_emp, s.id, a.n, true from setores s, (values ('Produção'), ('Manutenção')) a(n) where s.empresa_id = v_emp;

    -- colaboradores
    create temp table if not exists _s (i int, id uuid); truncate _s;
    insert into _s select row_number() over (order by nome), id from setores where empresa_id = v_emp;
    create temp table if not exists _t (i int, id uuid, nome text); truncate _t;
    insert into _t select row_number() over (order by nome), id, nome from turnos where empresa_id = v_emp;
    insert into colaboradores (empresa_id, nome, cracha, setor_id, turno_id, area_id, ativo)
    select v_emp, 'Colaborador ' || g.n || ' da Carga ' || e, (100000 + g.n)::text, s.id, t.id,
           (select a.id from areas a where a.setor_id = s.id order by a.nome limit 1 offset (g.n % 2)), true
    from generate_series(1, n_col) g(n)
    join _s s on s.i = 1 + (g.n % n_set)
    join _t t on t.i = 1 + (g.n % 3);

    -- gestão: 60% líderes (setor+turno), 20% supervisores (setor), 10% coordenadores, 5% gerentes, 3% RH, 2% diretoria
    insert into gestores (empresa_id, nome, email, cargo, resumo_diario)
    select v_emp, initcap(x.c) || ' ' || g.n || ' Carga ' || e, x.c || g.n || '.e' || e || '@carga.test', x.c, x.c in ('gerente','diretoria')
    from generate_series(1, n_ges) g(n),
    lateral (select case when g.n <= n_ges * 0.60 then 'lider' when g.n <= n_ges * 0.80 then 'supervisor' when g.n <= n_ges * 0.90 then 'coordenador'
                         when g.n <= n_ges * 0.95 then 'gerente' when g.n <= n_ges * 0.98 then 'rh' else 'diretoria' end as c) x;
    insert into gestor_escopos (gestor_id, setor_id, turno_id)
    select g.id, s.id, case when g.cargo = 'lider' then t.id end
    from (select id, cargo, row_number() over (partition by cargo order by email) k from gestores where empresa_id = v_emp) g
    join _s s on case g.cargo when 'lider' then s.i = 1 + ((g.k - 1) % n_set)
                              when 'supervisor' then s.i = 1 + ((g.k - 1) % n_set)
                              when 'coordenador' then s.i in (1 + ((g.k - 1) * 2) % n_set, 1 + ((g.k - 1) * 2 + 1) % n_set)
                              when 'gerente' then s.i between 1 + ((g.k - 1) * 4) % n_set and 4 + ((g.k - 1) * 4) % n_set
                              else false end
    left join _t t on t.i = 1 + ((g.k - 1) / n_set) % 3
    on conflict do nothing;

    -- justificativas ao longo dos anos
    insert into justificativas (empresa_id, colaborador_id, setor_id, area_id, turno_id, turno_nome, colaborador_nome, colaborador_cracha,
                                data, tipo, hora_chegada, hora_saida, categoria, motivo, modalidade, canal, cargos_nivel1, status, solicitante_nivel,
                                decidido_em, decidido_por_desc, email_enviado, criado_em)
    select c.empresa_id, c.id, c.setor_id, c.area_id, c.turno_id, t.nome, c.nome, c.cracha, d.dia, d.tipo,
           case when d.tipo = 'chegada_atrasada' then ('07:' || lpad((10 + (random() * 40)::int)::text, 2, '0'))::time end,
           case when d.tipo = 'saida_antecipada' then ('13:' || lpad((10 + (random() * 40)::int)::text, 2, '0'))::time end,
           (array['Transporte / trânsito', 'Saúde / consulta médica', 'Assunto familiar', 'Outro'])[1 + (random() * 3)::int],
           'Gerado pelo teste de carga', 'retroativa', 'web', '{lider,analista,coordenador,supervisor,gerente,diretoria}', d.st, 0,
           case when d.st <> 'pendente' then d.dia + interval '1 day' end,
           case when d.st <> 'pendente' then 'Líder · Carga' end,
           d.st = 'aprovado', d.dia + interval '8 hours'
    from colaboradores c
    join turnos t on t.id = c.turno_id
    cross join lateral (
      select dia, tipo, case when dia > current_date - 7 and r < 0.6 then 'pendente' when r < 0.85 then 'aprovado' when r < 0.95 then 'recusado' else 'cancelado' end st
      from (select (current_date - (random() * 365 * n_anos)::int) dia,
                   (array['chegada_atrasada','saida_antecipada','falta','intervalo'])[1 + (random() * 3)::int] tipo,
                   random() r, c.id x
            from generate_series(1, n_ano * n_anos)) z
    ) d
    where c.empresa_id = v_emp;

    -- etapas de aprovação e trilha de auditoria (2 linhas por justificativa)
    insert into aprovacoes (empresa_id, justificativa_id, nivel, decisao, gestor_desc, criado_em)
    select empresa_id, id, 1, case status when 'recusado' then 'recusado' else 'aprovado' end, decidido_por_desc, decidido_em
    from justificativas where empresa_id = v_emp and status in ('aprovado', 'recusado');
    insert into auditoria (empresa_id, ator_tipo, ator_nome, acao, entidade, entidade_id, ip, user_agent, criado_em)
    select empresa_id, 'colaborador', colaborador_nome, 'justificativa.criada', 'justificativa', id::text, '10.0.0.1', 'carga', criado_em
    from justificativas where empresa_id = v_emp
    union all
    select empresa_id, 'gestor', 'Líder · Carga', 'justificativa.aprovada', 'justificativa', id::text, '10.0.0.2', 'carga', decidido_em
    from justificativas where empresa_id = v_emp and decidido_em is not null;

    raise notice 'empresa carga-% pronta em %', e, clock_timestamp() - t0;
  end loop;
end $$;

analyze empresas; analyze colaboradores; analyze gestores; analyze gestor_escopos; analyze justificativas; analyze aprovacoes; analyze auditoria;

select (select count(*) from empresas where slug like 'carga-%') empresas,
       (select count(*) from colaboradores c join empresas e on e.id = c.empresa_id where e.slug like 'carga-%') colaboradores,
       (select count(*) from gestores g join empresas e on e.id = g.empresa_id where e.slug like 'carga-%') gestores,
       (select count(*) from justificativas) justificativas_total,
       (select count(*) from aprovacoes) aprovacoes_total,
       (select count(*) from auditoria) auditoria_total;
