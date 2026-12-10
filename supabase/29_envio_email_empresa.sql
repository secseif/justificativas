-- =====================================================================
-- 29 · Forma de envio de e-mail por empresa
--  - "resend": envio pelo serviço da plataforma, com o remetente de um domínio verificado
--  - "smtp": pela caixa da própria empresa (ex.: Outlook / Microsoft 365), aparece em "Itens enviados"
--  A senha do SMTP fica CIFRADA (chave CHAVE_CRIPTO na Vercel) e esta tabela só é lida pelo servidor.
-- Rode depois do 28. Pode rodar mais de uma vez.
-- =====================================================================
create table if not exists public.empresas_email (
  empresa_id         uuid primary key references public.empresas(id) on delete cascade,
  modo               text not null default 'resend' check (modo in ('resend','smtp')),
  remetente          text,              -- resend: endereço do domínio verificado (vazio = padrão da plataforma)
  nome_remetente     text,              -- nome que aparece (vazio = "Empresa · Justificativas")
  smtp_host          text,
  smtp_porta         int default 587,
  smtp_seguro        boolean not null default false,  -- true = SSL direto (porta 465); false = STARTTLS (587)
  smtp_usuario       text,
  smtp_senha_cifrada text,
  testado_em         timestamptz,
  teste_ok           boolean,
  ultimo_erro        text,
  atualizado_em      timestamptz not null default now()
);
alter table public.empresas_email enable row level security;   -- sem políticas: só o servidor acessa
revoke all on public.empresas_email from anon, authenticated;

insert into public.versoes_banco (numero) values (29) on conflict do nothing;
notify pgrst, 'reload schema';
select (select max(numero) from public.versoes_banco) as versao_do_banco;
