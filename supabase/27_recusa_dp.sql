-- =====================================================================
-- 27 · Recusa formalizada ao DP
--  - Recusar pede confirmação e motivo; o DP recebe um e-mail "RECUSADA"
--    (motivo, quem recusou, observação interna opcional)
--  - A empresa pode desligar em Configurações ("Enviar recusas ao DP")
-- Rode depois do 26. Pode rodar mais de uma vez.
-- =====================================================================
alter table public.empresas add column if not exists recusa_ao_dp boolean not null default true;
alter table public.justificativas add column if not exists recusa_obs_interna text;   -- só DP/RH e gestão; o colaborador não vê

alter table public.justificativas drop constraint if exists just_email_extra_ck;
alter table public.justificativas add constraint just_email_extra_ck
  check (email_extra_pendente is null or email_extra_pendente in ('cancelamento','retificacao','recusa'));

insert into public.versoes_banco (numero) values (27) on conflict do nothing;
notify pgrst, 'reload schema';
select (select max(numero) from public.versoes_banco) as versao_do_banco;
