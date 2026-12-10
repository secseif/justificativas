-- =====================================================================
--  JUSTIFICATIVAS · 02 · SEGURANÇA (RLS), RELATÓRIOS E ROTINAS
--  Pode rodar de novo sempre que atualizar o sistema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Quem é o gestor logado?  (null se inativo, empresa inativa, ou se o
-- cargo exige verificação em duas etapas e o login não passou por ela)
-- ---------------------------------------------------------------------
-- (reexecução segura: remove versões anteriores que mudaram de formato no 05)
drop policy if exists sel on public.colaboradores;
drop policy if exists sel on public.justificativas;
drop function if exists public.meus_setores_completos();
drop function if exists public.minhas_chaves_turno();
drop function if exists public.minhas_chaves();
drop function if exists public.meus_escopos();
drop function if exists public.alertas_recorrencia();
drop function if exists public.rel_agregado(date,date,uuid,uuid,text,uuid,text,uuid);

create or replace function public.minha_empresa()
returns uuid language sql stable security definer set search_path = public as $$
  select g.empresa_id
  from gestores g join empresas e on e.id = g.empresa_id
  where g.ativo and e.ativo
    and lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and (
      not (g.cargo in ('rh','diretoria','admin') and e.exigir_mfa_gestao)
      or coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    )
  limit 1
$$;

create or replace function public.meu_cargo()
returns text language sql stable security definer set search_path = public as $$
  select g.cargo from gestores g
  where g.ativo and g.empresa_id = public.minha_empresa()
    and lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;

-- Setores/turnos que o gestor enxerga (inclui quem delegou para ele hoje)
create or replace function public.meus_escopos()
returns table (setor_id uuid, turno_id uuid)
language sql stable security definer set search_path = public as $$
  with eu as (
    select g.id, g.empresa_id from gestores g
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
  ),
  amplo as (
    select 1 from gestores g
    where g.id in (select id from ids)
      and g.cargo in ('rh','diretoria','admin')
      and not exists (select 1 from gestor_escopos x where x.gestor_id = g.id)
  )
  select s.id, null::uuid from setores s
  where s.empresa_id = (select empresa_id from eu) and exists (select 1 from amplo)
  union
  select x.setor_id, x.turno_id from gestor_escopos x where x.gestor_id in (select id from ids)
$$;

create or replace function public.meus_setores_completos()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct setor_id), '{}') from public.meus_escopos() where turno_id is null
$$;

create or replace function public.minhas_chaves_turno()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct setor_id::text || ':' || turno_id::text), '{}')
  from public.meus_escopos() where turno_id is not null
$$;

-- ---------------------------------------------------------------------
-- RLS — leitura direta pelo painel. Toda escrita passa pelo servidor.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['empresas','setores','turnos','colaboradores','gestores','gestor_escopos',
    'delegacoes','motivos','regras_aprovacao','justificativas','aprovacoes','anexos','push_inscricoes',
    'auditoria','webhooks','webhook_entregas','api_chaves','solicitacoes_lgpd','limites','envios_agendados']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

drop policy if exists sel on public.empresas;
create policy sel on public.empresas for select to authenticated
  using (id = (select public.minha_empresa()));

drop policy if exists sel on public.setores;
create policy sel on public.setores for select to authenticated
  using (empresa_id = (select public.minha_empresa()));

drop policy if exists sel on public.turnos;
create policy sel on public.turnos for select to authenticated
  using (empresa_id = (select public.minha_empresa()));

drop policy if exists sel on public.motivos;
create policy sel on public.motivos for select to authenticated
  using (empresa_id = (select public.minha_empresa()));

drop policy if exists sel on public.gestores;
create policy sel on public.gestores for select to authenticated
  using (empresa_id = (select public.minha_empresa()));

drop policy if exists sel on public.gestor_escopos;
create policy sel on public.gestor_escopos for select to authenticated
  using (exists (select 1 from public.gestores g where g.id = gestor_id and g.empresa_id = (select public.minha_empresa())));

drop policy if exists sel on public.colaboradores;
create policy sel on public.colaboradores for select to authenticated
  using (
    empresa_id = (select public.minha_empresa())
    and (
      setor_id = any ((select public.meus_setores_completos())::uuid[])
      or (setor_id::text || ':' || turno_id::text) = any ((select public.minhas_chaves_turno())::text[])
    )
  );

drop policy if exists sel on public.justificativas;
create policy sel on public.justificativas for select to authenticated
  using (
    empresa_id = (select public.minha_empresa())
    and (
      setor_id = any ((select public.meus_setores_completos())::uuid[])
      or (setor_id::text || ':' || turno_id::text) = any ((select public.minhas_chaves_turno())::text[])
    )
  );

drop policy if exists sel on public.aprovacoes;
create policy sel on public.aprovacoes for select to authenticated
  using (exists (select 1 from public.justificativas j where j.id = justificativa_id));

-- Lista de comprovantes (o arquivo em si só abre por link temporário do servidor)
drop policy if exists sel on public.anexos;
create policy sel on public.anexos for select to authenticated
  using (exists (select 1 from public.justificativas j where j.id = justificativa_id));

drop policy if exists sel on public.auditoria;
create policy sel on public.auditoria for select to authenticated
  using (empresa_id = (select public.minha_empresa()) and (select public.meu_cargo()) in ('admin','rh'));

-- Colaborador (sem login do Supabase) nunca lê direto: só pelo servidor.
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------
-- RELATÓRIOS (rodam com as permissões de quem chama — respeitam o RLS)
-- ---------------------------------------------------------------------
create or replace function public.rel_agregado(
  p_de date, p_ate date,
  p_setor uuid default null, p_turno uuid default null, p_tipo text default null,
  p_colab uuid default null, p_status text default 'validas'
) returns jsonb language sql stable security invoker set search_path = public as $$
  with base as (
    select j.* from justificativas j
    where j.data between p_de and p_ate
      and (p_setor is null or j.setor_id = p_setor)
      and (p_turno is null or j.turno_id = p_turno)
      and (p_tipo  is null or j.tipo = p_tipo)
      and (p_colab is null or j.colaborador_id = p_colab)
      and case p_status
            when 'aprovado' then j.status = 'aprovado'
            when 'todas'    then j.status <> 'cancelado'
            else j.status in ('pendente','aprovado') end
  )
  select jsonb_build_object(
    'total',          (select count(*) from base),
    'colaboradores',  (select count(distinct colaborador_id) from base),
    'minutos',        (select coalesce(sum(minutos), 0) from base where tipo <> 'chegada_adiantada'),
    'por_tipo',       (select coalesce(jsonb_object_agg(tipo, n), '{}') from (select tipo, count(*) n from base group by tipo) t),
    'por_turno',      (select coalesce(jsonb_agg(jsonb_build_object('id', turno_id, 'nome', nome, 'total', total, 'c', c) order by total desc), '[]')
                       from (select turno_id, max(turno_nome) nome, sum(n)::int total, jsonb_object_agg(tipo, n) c
                             from (select turno_id, turno_nome, tipo, count(*) n from base group by 1,2,3) a
                             group by turno_id) b),
    'por_setor',      (select coalesce(jsonb_agg(jsonb_build_object('id', b.setor_id, 'nome', s.nome, 'total', b.total, 'minutos', b.minutos) order by b.total desc), '[]')
                       from (select setor_id, count(*)::int total, coalesce(sum(minutos) filter (where tipo <> 'chegada_adiantada'), 0)::int minutos
                             from base group by setor_id) b
                       left join setores s on s.id = b.setor_id),
    'por_motivo',     (select coalesce(jsonb_agg(jsonb_build_object('nome', categoria, 'n', n) order by n desc, categoria), '[]')
                       from (select categoria, count(*)::int n from base group by categoria) m),
    'por_hora',       (select coalesce(jsonb_object_agg(h, n), '{}')
                       from (select extract(hour from case when tipo in ('chegada_atrasada','chegada_adiantada') then hora_chegada else hora_saida end)::int h,
                                    count(*)::int n
                             from base where tipo <> 'falta' group by 1) x where h is not null),
    'por_dia',        (select coalesce(jsonb_object_agg(d, n), '{}')
                       from (select extract(isodow from data)::int d, count(*)::int n from base group by 1) x),
    'ranking',        (select coalesce(jsonb_agg(r order by (r->>'total')::int desc, r->>'nome'), '[]') from (
                         select jsonb_build_object(
                           'id', colaborador_id,
                           'nome', max(colaborador_nome),
                           'cracha', max(colaborador_cracha),
                           'turno', (array_agg(turno_nome order by data desc))[1],
                           'total', count(*),
                           'minutos', coalesce(sum(minutos) filter (where tipo <> 'chegada_adiantada'), 0),
                           'ultima', max(data),
                           'c', jsonb_build_object(
                             'saida_antecipada',  count(*) filter (where tipo = 'saida_antecipada'),
                             'chegada_atrasada',  count(*) filter (where tipo = 'chegada_atrasada'),
                             'chegada_adiantada', count(*) filter (where tipo = 'chegada_adiantada'),
                             'intervalo',         count(*) filter (where tipo = 'intervalo'),
                             'falta',             count(*) filter (where tipo = 'falta'))
                         ) r
                         from base group by colaborador_id
                         order by count(*) desc limit 500) z)
  )
$$;

-- Evolução mensal por setor (visão da diretoria)
create or replace function public.rel_mensal(p_meses int default 12, p_setor uuid default null)
returns table (mes date, setor_id uuid, setor text, total int, minutos int, colaboradores int)
language sql stable security invoker set search_path = public as $$
  select date_trunc('month', j.data)::date, j.setor_id, s.nome,
         count(*)::int,
         coalesce(sum(j.minutos) filter (where j.tipo <> 'chegada_adiantada'), 0)::int,
         count(distinct j.colaborador_id)::int
  from justificativas j left join setores s on s.id = j.setor_id
  where j.data >= (date_trunc('month', current_date) - make_interval(months => greatest(p_meses, 1) - 1))::date
    and j.status in ('pendente','aprovado')
    and (p_setor is null or j.setor_id = p_setor)
  group by 1, 2, 3
  order by 1, 3
$$;

-- Colaboradores ativos por setor (para taxa por 100 colaboradores)
create or replace function public.headcount()
returns table (setor_id uuid, setor text, ativos int)
language sql stable security invoker set search_path = public as $$
  select c.setor_id, s.nome, count(*)::int
  from colaboradores c join setores s on s.id = c.setor_id
  where c.ativo group by 1, 2 order by 2
$$;

-- Quem passou do limite de recorrência configurado na empresa
create or replace function public.alertas_recorrencia()
returns table (colaborador_id uuid, nome text, cracha text, setor text, turno text, qtd int,
               minutos int, ultima date, tipos jsonb)
language sql stable security invoker set search_path = public as $$
  with cfg as (select recorrencia_qtd q, recorrencia_dias d from empresas where id = public.minha_empresa())
  select j.colaborador_id, max(j.colaborador_nome), max(j.colaborador_cracha), max(s.nome),
         (array_agg(j.turno_nome order by j.data desc))[1],
         count(*)::int,
         coalesce(sum(j.minutos) filter (where j.tipo <> 'chegada_adiantada'), 0)::int,
         max(j.data),
         jsonb_build_object(
           'saida_antecipada',  count(*) filter (where j.tipo = 'saida_antecipada'),
           'chegada_atrasada',  count(*) filter (where j.tipo = 'chegada_atrasada'),
           'chegada_adiantada', count(*) filter (where j.tipo = 'chegada_adiantada'),
           'intervalo',         count(*) filter (where j.tipo = 'intervalo'),
           'falta',             count(*) filter (where j.tipo = 'falta'))
  from justificativas j
  join setores s on s.id = j.setor_id
  cross join cfg
  where j.status in ('pendente','aprovado')
    and j.data >= current_date - cfg.d
  group by j.colaborador_id, cfg.q
  having count(*) >= cfg.q
  order by count(*) desc
$$;

-- ---------------------------------------------------------------------
-- Rotinas internas (só o servidor chama)
-- ---------------------------------------------------------------------
-- Limite de tentativas (senha/PIN, formulários públicos)
create or replace function public.consumir_limite(p_chave text, p_max int, p_janela_seg int)
returns boolean language plpgsql security definer set search_path = public as $$
declare c int;
begin
  insert into limites (chave, contador, expira_em)
  values (p_chave, 1, now() + make_interval(secs => p_janela_seg))
  on conflict (chave) do update set
    contador  = case when limites.expira_em < now() then 1 else limites.contador + 1 end,
    expira_em = case when limites.expira_em < now() then now() + make_interval(secs => p_janela_seg) else limites.expira_em end
  returning contador into c;
  return c <= p_max;
end $$;

-- Apaga auditoria antiga (retenção)
create or replace function public.purgar_auditoria(p_empresa uuid, p_antes timestamptz)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform set_config('app.purga', 'on', true);
  delete from auditoria where empresa_id = p_empresa and criado_em < p_antes;
  get diagnostics n = row_count;
  return n;
end $$;

-- Motivos e regra padrão para uma empresa nova
create or replace function public.preparar_empresa(p_empresa uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into motivos (empresa_id, nome, sensivel, exige_anexo, ordem) values
    (p_empresa, 'Saúde / consulta médica',        true,  true,  1),
    (p_empresa, 'Saúde de familiar',              true,  false, 2),
    (p_empresa, 'Transporte / trânsito',          false, false, 3),
    (p_empresa, 'Assuntos pessoais / documentos', false, false, 4),
    (p_empresa, 'Estudos / prova',                false, false, 5),
    (p_empresa, 'Problema em casa / emergência',  false, false, 6),
    (p_empresa, 'Luto',                           false, false, 7),
    (p_empresa, 'Hora extra / convocação',        false, false, 8),
    (p_empresa, 'Outro',                          false, false, 99)
  on conflict do nothing;
  insert into regras_aprovacao (empresa_id, nome, cargos_nivel1)
  select p_empresa, 'Padrão: qualquer liderança acima do colaborador (líder, analista, coordenador, supervisor, gerente ou diretor)',
         array['lider','analista','coordenador','supervisor','gerente','diretoria']
  where not exists (select 1 from regras_aprovacao where empresa_id = p_empresa);
end $$;

revoke execute on function public.consumir_limite(text,int,int)     from public, anon, authenticated;
revoke execute on function public.purgar_auditoria(uuid,timestamptz) from public, anon, authenticated;
revoke execute on function public.preparar_empresa(uuid)             from public, anon, authenticated;
revoke execute on function public.rel_agregado(date,date,uuid,uuid,text,uuid,text) from anon;
revoke execute on function public.rel_mensal(int,uuid)   from anon;
revoke execute on function public.headcount()            from anon;
revoke execute on function public.alertas_recorrencia()  from anon;

-- Tempo real no painel
do $$
begin
  alter publication supabase_realtime add table public.justificativas;
exception when duplicate_object then null;
end $$;
