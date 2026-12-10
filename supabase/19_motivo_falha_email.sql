-- =====================================================================
--  JUSTIFICATIVAS · 19 · MOTIVO DA FALHA DO E-MAIL
--  Guarda o último erro de envio do e-mail oficial, para o cartão
--  mostrar "e-mail NÃO enviado: <motivo>". Pode rodar de novo.
-- =====================================================================
alter table public.justificativas add column if not exists email_erro    text;
alter table public.justificativas add column if not exists email_erro_em timestamptz;
notify pgrst, 'reload schema';
