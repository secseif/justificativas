-- Adiciona o modo "ao_aprovar": ao aprovar várias de uma vez (aprovar selecionadas),
-- as aprovadas naquele momento vão juntas num e-mail. Uma só = modelo de hoje.
alter table public.empresas drop constraint if exists empresas_email_agrupar_chk;
alter table public.empresas add constraint empresas_email_agrupar_chk
  check (email_agrupar in ('individual','turno','dia','ao_aprovar'));
