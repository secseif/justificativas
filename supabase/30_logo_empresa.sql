-- =====================================================================
-- 30 · Logo enviada como imagem (em vez de colar um endereço)
-- A imagem fica numa tabela só do servidor e é servida em /api/marca/<empresa>.
-- Rode depois do 29. Pode rodar mais de uma vez.
-- =====================================================================
create table if not exists public.empresas_logo (
  empresa_id    uuid primary key references public.empresas(id) on delete cascade,
  mime          text not null check (mime in ('image/png','image/jpeg','image/webp')),
  dados         text not null,          -- base64
  atualizado_em timestamptz not null default now()
);
alter table public.empresas_logo enable row level security;   -- sem políticas: só o servidor acessa
revoke all on public.empresas_logo from anon, authenticated;

insert into public.versoes_banco (numero) values (30) on conflict do nothing;
notify pgrst, 'reload schema';
select (select max(numero) from public.versoes_banco) as versao_do_banco;
