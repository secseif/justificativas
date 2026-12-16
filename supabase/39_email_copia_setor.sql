-- E-mails fixos em cópia (CC) por setor, no e-mail oficial enviado ao RH/DP.
-- Soma com a cópia geral da empresa. Vários: separe por vírgula.
alter table public.setores add column if not exists email_copia text;
