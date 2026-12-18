-- Modo de agrupamento dos e-mails oficiais enviados ao RH:
--   individual = um e-mail por justificativa (padrão, como hoje)
--   turno      = junta por setor+turno e envia no fim de cada turno
--   dia        = junta por setor+turno e envia no fim do expediente administrativo
alter table public.empresas add column if not exists email_agrupar text not null default 'individual';
alter table public.empresas drop constraint if exists empresas_email_agrupar_chk;
alter table public.empresas add constraint empresas_email_agrupar_chk check (email_agrupar in ('individual','turno','dia'));
