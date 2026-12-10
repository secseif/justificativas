-- =====================================================================
-- 21 · Monitoramento, suporte, rotinas por empresa e retenção do Marco Civil
-- Rode depois do 20. Pode rodar mais de uma vez.
-- =====================================================================

-- ---------- Erros do sistema (agrupados por "impressão digital") ----------
create table if not exists public.erros_sistema (
  id           bigserial primary key,
  fingerprint  text not null unique,
  origem       text not null,              -- servidor | navegador | rotina | email
  mensagem     text not null,
  detalhe      text,
  rota         text,
  empresa_id   uuid references public.empresas(id) on delete set null,
  usuario      text,
  contagem     int not null default 1,
  primeiro_em  timestamptz not null default now(),
  ultimo_em    timestamptz not null default now(),
  alertado_em  timestamptz,
  resolvido    boolean not null default false,
  resolvido_em timestamptz
);
create index if not exists erros_sistema_abertos on public.erros_sistema (resolvido, ultimo_em desc);
alter table public.erros_sistema enable row level security;   -- só o servidor (service role) acessa

-- Registra (ou soma) um erro de forma atômica; devolve se é preciso alertar
create or replace function public.registrar_erro(
  p_fp text, p_origem text, p_msg text, p_detalhe text, p_rota text, p_empresa uuid, p_usuario text, p_intervalo_min int default 60
) returns jsonb language plpgsql security definer set search_path = public as $$
declare r erros_sistema;
declare alertar boolean;
begin
  insert into erros_sistema as e (fingerprint, origem, mensagem, detalhe, rota, empresa_id, usuario)
  values (p_fp, p_origem, left(p_msg, 1000), left(p_detalhe, 4000), left(p_rota, 300), p_empresa, left(p_usuario, 200))
  on conflict (fingerprint) do update set
    contagem = e.contagem + 1,
    ultimo_em = now(),
    detalhe = coalesce(excluded.detalhe, e.detalhe),
    empresa_id = coalesce(excluded.empresa_id, e.empresa_id),
    usuario = coalesce(excluded.usuario, e.usuario),
    resolvido = false,              -- voltou a acontecer: reabre
    resolvido_em = null
  returning * into r;
  alertar := r.alertado_em is null or r.alertado_em < now() - make_interval(mins => p_intervalo_min) or r.contagem = 1;
  if alertar then update erros_sistema set alertado_em = now() where id = r.id; end if;
  return jsonb_build_object('id', r.id, 'contagem', r.contagem, 'alertar', alertar, 'novo', r.contagem = 1);
end $$;
revoke execute on function public.registrar_erro(text,text,text,text,text,uuid,text,int) from public, anon, authenticated;

-- ---------- Execuções das rotinas agendadas ----------
create table if not exists public.rotinas_execucoes (
  rotina        text primary key,            -- emails | diario | escalonar
  ultima_inicio timestamptz,
  ultima_fim    timestamptz,
  ultima_ok     boolean,
  ultima_msg    text,
  duracao_ms    int,
  falhas_seguidas int not null default 0
);
alter table public.rotinas_execucoes enable row level security;

-- ---------- Versão do banco (o sistema confere se os scripts foram todos rodados) ----------
create table if not exists public.versoes_banco (
  numero      int primary key,
  aplicado_em timestamptz not null default now()
);
alter table public.versoes_banco enable row level security;
insert into public.versoes_banco (numero) values (21) on conflict do nothing;

-- ---------- Chamados de suporte ----------
create table if not exists public.chamados (
  id            uuid primary key default gen_random_uuid(),
  protocolo     text not null unique,
  empresa_id    uuid references public.empresas(id) on delete set null,
  empresa_nome  text,
  origem        text not null check (origem in ('gestao','colaborador','publico')),
  nome          text,
  contato       text,
  assunto       text not null,
  mensagem      text not null,
  pagina        text,
  navegador     text,
  status        text not null default 'aberto' check (status in ('aberto','em_andamento','resolvido')),
  resposta      text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists chamados_status on public.chamados (status, criado_em desc);
alter table public.chamados enable row level security;

-- ---------- Marco Civil (Lei 12.965/2014, art. 15): registros de acesso por 6 meses ----------
-- Quando uma empresa é excluída, os registros de acesso (IP, data/hora, ação) dos últimos 6 meses
-- são guardados aqui, sem o conteúdo das justificativas, e apagados automaticamente depois.
create table if not exists public.registros_acesso_retidos (
  id          bigserial primary key,
  empresa_id  uuid,                 -- sem chave estrangeira: a empresa já não existe
  empresa_nome text,
  ator_tipo   text,
  ator_id     uuid,
  acao        text,
  ip          text,
  user_agent  text,
  criado_em   timestamptz not null,
  apagar_em   timestamptz not null
);
create index if not exists registros_acesso_retidos_apagar on public.registros_acesso_retidos (apagar_em);
alter table public.registros_acesso_retidos enable row level security;

create or replace function public.excluir_dados_empresa(p_empresa uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb;
declare v_nome text;
begin
  select nome into v_nome from empresas where id = p_empresa;
  select jsonb_build_object(
    'colaboradores',  (select count(*) from colaboradores  where empresa_id = p_empresa),
    'gestores',       (select count(*) from gestores       where empresa_id = p_empresa),
    'justificativas', (select count(*) from justificativas where empresa_id = p_empresa),
    'aprovacoes',     (select count(*) from aprovacoes     where empresa_id = p_empresa),
    'anexos',         (select count(*) from anexos         where empresa_id = p_empresa),
    'auditoria',      (select count(*) from auditoria      where empresa_id = p_empresa)
  ) into c;
  insert into registros_acesso_retidos (empresa_id, empresa_nome, ator_tipo, ator_id, acao, ip, user_agent, criado_em, apagar_em)
  select empresa_id, v_nome, ator_tipo, ator_id, acao, ip, user_agent, criado_em, criado_em + interval '6 months'
  from auditoria where empresa_id = p_empresa and ip is not null and criado_em > now() - interval '6 months';
  c := c || jsonb_build_object('registros_acesso_retidos', (select count(*) from registros_acesso_retidos where empresa_id = p_empresa));
  perform set_config('app.purga', 'on', true);
  delete from auditoria where empresa_id = p_empresa;
  delete from empresas  where id = p_empresa;   -- o resto sai em cascata
  return c;
end $$;
revoke execute on function public.excluir_dados_empresa(uuid) from public, anon, authenticated;

-- ---------- Rotina diária retomável por empresa ----------
alter table public.empresas add column if not exists rotina_diaria_em date;

-- ---------- Resumo diário por e-mail ----------
-- vazio = padrão do cargo (gerência e diretoria recebem); a pessoa liga/desliga em "Minha conta"
alter table public.gestores add column if not exists resumo_diario boolean;

-- ---------- Índices medidos no teste de carga (10 empresas × 1.000 colaboradores × 5 anos = 600 mil justificativas) ----------
-- As telas já estavam rápidas com os índices existentes; estes aceleram a verificação de saúde (de ~390 ms para poucos ms).
create index if not exists just_email_erro_idx on public.justificativas (email_erro_em) where email_erro is not null and not email_enviado;
create index if not exists just_pergunta_atraso_idx on public.justificativas (pergunta_em) where status = 'aprovado' and not pergunta_enviada;

notify pgrst, 'reload schema';

select (select max(numero) from public.versoes_banco) as versao_do_banco;
