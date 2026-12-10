-- =====================================================================
-- 24 · Atraso com "ainda não sei o horário"
-- O colaborador avisa o atraso sem saber a hora; a liderança aprova o motivo; o e-mail ao RH espera
-- o horário real, informado pelo colaborador ao chegar (vale sozinho se for de dentro da unidade)
-- ou pela gestão (pergunta no fim do turno).
-- Rode depois do 23. Pode rodar mais de uma vez.
-- =====================================================================
alter table public.justificativas add column if not exists horario_a_informar boolean not null default false;
insert into public.versoes_banco (numero) values (24) on conflict do nothing;
notify pgrst, 'reload schema';
select (select max(numero) from public.versoes_banco) as versao_do_banco;
