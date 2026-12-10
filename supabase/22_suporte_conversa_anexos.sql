-- =====================================================================
-- 22 · Suporte: conversa dentro do chamado, prints/fotos e aba "Suporte"
-- Rode depois do 21. Pode rodar mais de uma vez.
-- =====================================================================

-- Quem abriu (para a pessoa acompanhar os próprios chamados no sistema)
alter table public.chamados add column if not exists autor_gestor_id uuid references public.gestores(id) on delete set null;
alter table public.chamados add column if not exists autor_colaborador_id uuid references public.colaboradores(id) on delete set null;
alter table public.chamados add column if not exists ultima_atividade_em timestamptz not null default now();
alter table public.chamados add column if not exists novidade_cliente boolean not null default false;  -- suporte respondeu e o cliente ainda não viu
alter table public.chamados add column if not exists novidade_suporte boolean not null default true;   -- cliente escreveu e o suporte ainda não viu
create index if not exists chamados_autor_gestor on public.chamados (autor_gestor_id, ultima_atividade_em desc);
create index if not exists chamados_autor_colab on public.chamados (autor_colaborador_id, ultima_atividade_em desc);
create index if not exists chamados_empresa on public.chamados (empresa_id, ultima_atividade_em desc);

-- Mensagens (a primeira é a descrição do problema)
create table if not exists public.chamado_mensagens (
  id          uuid primary key default gen_random_uuid(),
  chamado_id  uuid not null references public.chamados(id) on delete cascade,
  autor_tipo  text not null check (autor_tipo in ('cliente','suporte')),
  autor_nome  text,
  texto       text not null,
  criado_em   timestamptz not null default now()
);
create index if not exists chamado_mensagens_chamado on public.chamado_mensagens (chamado_id, criado_em);
alter table public.chamado_mensagens enable row level security;   -- só o servidor acessa

-- Prints e fotos (ficam no bucket privado "suporte"; links temporários)
create table if not exists public.chamado_anexos (
  id          uuid primary key default gen_random_uuid(),
  chamado_id  uuid not null references public.chamados(id) on delete cascade,
  mensagem_id uuid references public.chamado_mensagens(id) on delete cascade,
  caminho     text not null,
  nome        text,
  tipo        text not null,
  tamanho     int not null,
  criado_em   timestamptz not null default now()
);
create index if not exists chamado_anexos_chamado on public.chamado_anexos (chamado_id);
alter table public.chamado_anexos enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('suporte', 'suporte', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Chamados antigos (do script 21): a descrição vira a primeira mensagem e a resposta, a segunda
insert into public.chamado_mensagens (chamado_id, autor_tipo, autor_nome, texto, criado_em)
select c.id, 'cliente', c.nome, c.mensagem, c.criado_em from public.chamados c
where not exists (select 1 from public.chamado_mensagens m where m.chamado_id = c.id);
insert into public.chamado_mensagens (chamado_id, autor_tipo, autor_nome, texto, criado_em)
select c.id, 'suporte', 'Suporte', c.resposta, c.atualizado_em from public.chamados c
where c.resposta is not null and not exists (select 1 from public.chamado_mensagens m where m.chamado_id = c.id and m.autor_tipo = 'suporte');
update public.chamados set novidade_suporte = false where status = 'resolvido';

-- Exclusão da empresa também leva os chamados dela (os arquivos são removidos pelo sistema antes)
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
    'auditoria',      (select count(*) from auditoria      where empresa_id = p_empresa),
    'chamados',       (select count(*) from chamados       where empresa_id = p_empresa)
  ) into c;
  insert into registros_acesso_retidos (empresa_id, empresa_nome, ator_tipo, ator_id, acao, ip, user_agent, criado_em, apagar_em)
  select empresa_id, v_nome, ator_tipo, ator_id, acao, ip, user_agent, criado_em, criado_em + interval '6 months'
  from auditoria where empresa_id = p_empresa and ip is not null and criado_em > now() - interval '6 months';
  c := c || jsonb_build_object('registros_acesso_retidos', (select count(*) from registros_acesso_retidos where empresa_id = p_empresa));
  delete from chamados where empresa_id = p_empresa;
  perform set_config('app.purga', 'on', true);
  delete from auditoria where empresa_id = p_empresa;
  delete from empresas  where id = p_empresa;   -- o resto sai em cascata
  return c;
end $$;
revoke execute on function public.excluir_dados_empresa(uuid) from public, anon, authenticated;

insert into public.versoes_banco (numero) values (22) on conflict do nothing;

notify pgrst, 'reload schema';

select (select max(numero) from public.versoes_banco) as versao_do_banco;
