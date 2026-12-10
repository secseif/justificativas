-- =====================================================================
-- 31 · Envio pelo Microsoft 365 via Microsoft Graph (sem senha da caixa)
-- A TI registra um aplicativo no Azure com a permissão Mail.Send, limitada à caixa que envia.
-- O segredo do aplicativo fica CIFRADO (CHAVE_CRIPTO). Rode depois do 30. Pode rodar mais de uma vez.
-- =====================================================================
alter table public.empresas_email add column if not exists graph_tenant text;             -- ID do diretório (locatário)
alter table public.empresas_email add column if not exists graph_client_id text;          -- ID do aplicativo (cliente)
alter table public.empresas_email add column if not exists graph_segredo_cifrado text;    -- segredo do cliente, cifrado
alter table public.empresas_email add column if not exists graph_remetente text;          -- caixa que envia (ex.: rh@empresa.com.br)

alter table public.empresas_email drop constraint if exists empresas_email_modo_check;
alter table public.empresas_email add constraint empresas_email_modo_check check (modo in ('resend','smtp','graph'));

insert into public.versoes_banco (numero) values (31) on conflict do nothing;
notify pgrst, 'reload schema';
select (select max(numero) from public.versoes_banco) as versao_do_banco;
