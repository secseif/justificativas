-- Assinatura online (Mercado Pago): guarda a referência da assinatura recorrente de cada empresa.
alter table public.empresas add column if not exists assinatura_id text;      -- id do preapproval no Mercado Pago
alter table public.empresas add column if not exists assinatura_status text;   -- authorized | paused | cancelled | pending
alter table public.empresas add column if not exists assinatura_em timestamptz;
