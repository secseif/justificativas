-- =====================================================================
-- 23 · Contatos comerciais da página de apresentação (formulário "piloto grátis")
-- Rode depois do 22. Pode rodar mais de uma vez.
-- =====================================================================
create table if not exists public.leads (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  empresa       text not null,
  cargo         text,
  email         text not null,
  telefone      text,
  colaboradores text,
  mensagem      text,
  origem        jsonb,             -- utm_source, utm_campaign, gclid, referrer...
  ip            text,
  status        text not null default 'novo' check (status in ('novo','em_contato','piloto','cliente','descartado')),
  anotacao      text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists leads_status on public.leads (status, criado_em desc);
alter table public.leads enable row level security;   -- só o servidor acessa

insert into public.versoes_banco (numero) values (23) on conflict do nothing;
notify pgrst, 'reload schema';
select (select max(numero) from public.versoes_banco) as versao_do_banco;
