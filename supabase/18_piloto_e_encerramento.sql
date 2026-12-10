-- =====================================================================
--  JUSTIFICATIVAS · 18 · PILOTO, MODO SOMENTE LEITURA E EXCLUSÃO
--  · Empresa em piloto: aviso 15 dias antes do fim
--  · Fim do piloto sem assinatura: modo somente leitura (consulta,
--    relatórios e exportação continuam; nada novo entra)
--  · 30 dias depois: exclusão dos dados, com aviso 7 dias antes e
--    comprovante (protocolo) enviado ao cliente
--  Empresas que já existem continuam como "ativa" (assinatura).
--  Rode depois do 17. Pode rodar de novo.
-- =====================================================================
alter table public.empresas add column if not exists situacao              text not null default 'ativa';
alter table public.empresas add column if not exists piloto_fim            date;
alter table public.empresas add column if not exists somente_leitura_desde timestamptz;
alter table public.empresas add column if not exists exclusao_em           timestamptz;
alter table public.empresas add column if not exists aviso_fim_piloto_em   timestamptz;
alter table public.empresas add column if not exists aviso_exclusao_em     timestamptz;

do $$ begin
  alter table public.empresas add constraint empresas_situacao_ck check (situacao in ('piloto','ativa','somente_leitura'));
exception when duplicate_object then null; end $$;

-- Comprovantes de exclusão: ficam guardados depois que os dados da empresa somem
create table if not exists public.plataforma_exclusoes (
  id            uuid primary key default gen_random_uuid(),
  protocolo     text not null unique,
  empresa_id    uuid not null,          -- sem vínculo: a empresa não existe mais
  empresa_nome  text not null,
  empresa_slug  text not null,
  motivo        text not null,
  contagens     jsonb not null,
  arquivos      int not null default 0,
  resumo_hash   text not null,          -- SHA-256 do resumo enviado ao cliente
  enviado_para  text,
  executado_em  timestamptz not null default now()
);
alter table public.plataforma_exclusoes enable row level security;  -- só o servidor acessa
revoke all on public.plataforma_exclusoes from anon, authenticated;

-- Conta e apaga tudo da empresa (inclusive a auditoria, que normalmente é imutável)
create or replace function public.excluir_dados_empresa(p_empresa uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb;
begin
  select jsonb_build_object(
    'colaboradores',  (select count(*) from colaboradores  where empresa_id = p_empresa),
    'gestores',       (select count(*) from gestores       where empresa_id = p_empresa),
    'justificativas', (select count(*) from justificativas where empresa_id = p_empresa),
    'aprovacoes',     (select count(*) from aprovacoes     where empresa_id = p_empresa),
    'anexos',         (select count(*) from anexos         where empresa_id = p_empresa),
    'auditoria',      (select count(*) from auditoria      where empresa_id = p_empresa)
  ) into c;
  perform set_config('app.purga', 'on', true);
  delete from auditoria where empresa_id = p_empresa;
  delete from empresas  where id = p_empresa;   -- o resto sai em cascata
  return c;
end $$;
revoke execute on function public.excluir_dados_empresa(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';

select nome, situacao, piloto_fim from public.empresas order by nome;
