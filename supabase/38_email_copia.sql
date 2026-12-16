-- E-mails fixos em cópia (CC) no e-mail oficial enviado ao RH/DP.
-- Pode ter vários, separados por vírgula ou ponto e vírgula.
alter table public.empresas add column if not exists email_copia text;
