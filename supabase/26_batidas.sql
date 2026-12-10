-- =====================================================================
-- 26 · "O que aconteceu com a batida?"
--  - Chegada / Intervalo / Saída / Saí no meio do expediente / Falta, cada um com as opções prováveis
--  - Novos tipos: esquecimento de marcação, saída após o horário (hora extra), saída no meio do expediente
--  - "Não lembro o horário": vai com o horário do turno e a liderança confirma na aprovação
--  - Turno pode ter o horário de início do intervalo (almoço/janta)
-- Rode depois do 25. Pode rodar mais de uma vez.
-- =====================================================================
alter table public.justificativas drop constraint if exists justificativas_tipo_check;
alter table public.justificativas add constraint justificativas_tipo_check check (tipo in
  ('saida_antecipada','chegada_atrasada','chegada_adiantada','falta','intervalo','saida_tardia','saida_expediente','esquecimento'));

alter table public.justificativas add column if not exists situacao text;                 -- a opção escolhida (ex.: esq_volta_intervalo)
alter table public.justificativas add column if not exists hora_fim time;                 -- esquecimento da saída do fim do turno
alter table public.justificativas add column if not exists horario_estimado boolean not null default false;  -- "não lembro o horário"
alter table public.justificativas add column if not exists horario_confirmado_por text;   -- quem confirmou o horário estimado
alter table public.justificativas add column if not exists horario_confirmado_em timestamptz;

alter table public.turnos add column if not exists intervalo_inicio time;                 -- ex.: 11:00 (opcional)

-- Motivos novos
insert into public.motivos (empresa_id, nome, sensivel, exige_anexo, ordem)
select id, 'Esqueci de marcar o ponto', false, false, 9 from public.empresas
on conflict do nothing;
insert into public.motivos (empresa_id, nome, sensivel, exige_anexo, ordem)
select id, 'Relógio de ponto com defeito / sem crachá', false, false, 10 from public.empresas
on conflict do nothing;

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
    (p_empresa, 'Esqueci de marcar o ponto',      false, false, 9),
    (p_empresa, 'Relógio de ponto com defeito / sem crachá', false, false, 10),
    (p_empresa, 'Outro',                          false, false, 99)
  on conflict do nothing;
  insert into regras_aprovacao (empresa_id, nome, cargos_nivel1)
  select p_empresa, 'Padrão: qualquer liderança acima do colaborador (líder, analista, coordenador, supervisor, gerente ou diretor)',
         array['lider','analista','coordenador','supervisor','gerente','diretoria']
  where not exists (select 1 from regras_aprovacao where empresa_id = p_empresa);
end $$;
revoke execute on function public.preparar_empresa(uuid) from public, anon, authenticated;

-- Relatórios: novos tipos; hora extra (chegada adiantada e saída após o horário) não soma como tempo fora
create or replace function public.rel_agregado(
  p_de date, p_ate date,
  p_setor uuid default null, p_turno uuid default null, p_tipo text default null,
  p_colab uuid default null, p_status text default 'validas', p_area uuid default null
) returns jsonb language sql stable security invoker set search_path = public as $$
  with base as (
    select j.* from justificativas j
    where j.data between p_de and p_ate
      and (p_setor is null or j.setor_id = p_setor)
      and (p_turno is null or j.turno_id = p_turno)
      and (p_area  is null or j.area_id = p_area)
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
    'minutos',        (select coalesce(sum(minutos), 0) from base where tipo not in ('chegada_adiantada','saida_tardia')),
    'por_tipo',       (select coalesce(jsonb_object_agg(tipo, n), '{}') from (select tipo, count(*) n from base group by tipo) t),
    'por_turno',      (select coalesce(jsonb_agg(jsonb_build_object('id', turno_id, 'nome', nome, 'total', total, 'c', c) order by total desc), '[]')
                       from (select turno_id, max(turno_nome) nome, sum(n)::int total, jsonb_object_agg(tipo, n) c
                             from (select turno_id, turno_nome, tipo, count(*) n from base group by 1,2,3) a
                             group by turno_id) b),
    'por_setor',      (select coalesce(jsonb_agg(jsonb_build_object('id', b.setor_id, 'nome', s.nome, 'total', b.total, 'minutos', b.minutos) order by b.total desc), '[]')
                       from (select setor_id, count(*)::int total, coalesce(sum(minutos) filter (where tipo not in ('chegada_adiantada','saida_tardia')), 0)::int minutos
                             from base group by setor_id) b
                       left join setores s on s.id = b.setor_id),
    'por_area',       (select coalesce(jsonb_agg(jsonb_build_object('id', area_id, 'nome', nome, 'total', total) order by total desc), '[]')
                       from (select area_id, max(area_nome) nome, count(*)::int total from base where area_id is not null group by area_id) x),
    'por_motivo',     (select coalesce(jsonb_agg(jsonb_build_object('nome', categoria, 'n', n) order by n desc, categoria), '[]')
                       from (select categoria, count(*)::int n from base group by categoria) m),
    'por_hora',       (select coalesce(jsonb_object_agg(h, n), '{}')
                       from (select extract(hour from case when tipo in ('chegada_atrasada','chegada_adiantada') then hora_chegada when tipo = 'esquecimento' then coalesce(hora_chegada, hora_saida, hora_retorno, hora_fim) else hora_saida end)::int h,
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
                           'minutos', coalesce(sum(minutos) filter (where tipo not in ('chegada_adiantada','saida_tardia')), 0),
                           'ultima', max(data),
                           'c', jsonb_build_object(
                             'saida_antecipada',  count(*) filter (where tipo = 'saida_antecipada'),
                             'chegada_atrasada',  count(*) filter (where tipo = 'chegada_atrasada'),
                             'chegada_adiantada', count(*) filter (where tipo = 'chegada_adiantada'),
                             'intervalo',         count(*) filter (where tipo = 'intervalo'),
                             'saida_tardia',      count(*) filter (where tipo = 'saida_tardia'),
                             'saida_expediente',  count(*) filter (where tipo = 'saida_expediente'),
                             'esquecimento',      count(*) filter (where tipo = 'esquecimento'),
                             'falta',             count(*) filter (where tipo = 'falta'))
                         ) r
                         from base group by colaborador_id
                         order by count(*) desc limit 500) z)
  )
$$;
revoke execute on function public.rel_agregado(date,date,uuid,uuid,text,uuid,text,uuid) from anon;

drop function if exists public.alertas_recorrencia();
create or replace function public.alertas_recorrencia()
returns table (colaborador_id uuid, nome text, cracha text, setor text, area text, turno text, qtd int,
               minutos int, ultima date, tipos jsonb)
language sql stable security invoker set search_path = public as $$
  with cfg as (select recorrencia_qtd q, recorrencia_dias d from empresas where id = public.minha_empresa())
  select j.colaborador_id, max(j.colaborador_nome), max(j.colaborador_cracha), max(s.nome),
         (array_agg(j.area_nome order by j.data desc))[1],
         (array_agg(j.turno_nome order by j.data desc))[1],
         count(*)::int,
         coalesce(sum(j.minutos) filter (where j.tipo not in ('chegada_adiantada','saida_tardia')), 0)::int,
         max(j.data),
         jsonb_build_object(
           'saida_antecipada',  count(*) filter (where j.tipo = 'saida_antecipada'),
           'chegada_atrasada',  count(*) filter (where j.tipo = 'chegada_atrasada'),
           'chegada_adiantada', count(*) filter (where j.tipo = 'chegada_adiantada'),
           'intervalo',         count(*) filter (where j.tipo = 'intervalo'),
                             'saida_tardia',      count(*) filter (where j.tipo = 'saida_tardia'),
                             'saida_expediente',  count(*) filter (where j.tipo = 'saida_expediente'),
                             'esquecimento',      count(*) filter (where j.tipo = 'esquecimento'),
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
revoke execute on function public.alertas_recorrencia() from anon;

create or replace function public.rel_mensal(p_meses int default 12, p_setor uuid default null)
returns table (mes date, setor_id uuid, setor text, total int, minutos int, colaboradores int)
language sql stable security invoker set search_path = public as $$
  select date_trunc('month', j.data)::date, j.setor_id, s.nome,
         count(*)::int,
         coalesce(sum(j.minutos) filter (where j.tipo not in ('chegada_adiantada','saida_tardia')), 0)::int,
         count(distinct j.colaborador_id)::int
  from justificativas j left join setores s on s.id = j.setor_id
  where j.data >= (date_trunc('month', current_date) - make_interval(months => greatest(p_meses, 1) - 1))::date
    and j.status in ('pendente','aprovado')
    and (p_setor is null or j.setor_id = p_setor)
  group by 1, 2, 3
  order by 1, 3
$$;

insert into public.versoes_banco (numero) values (26) on conflict do nothing;
notify pgrst, 'reload schema';
select (select max(numero) from public.versoes_banco) as versao_do_banco;
