-- 32_gestao_pelo_painel.sql
-- Gestão pelo painel:
--   • gestor registra a PRÓPRIA justificativa pelo painel (nada de banco novo para isso);
--   • "Promover para gestão": cria o acesso com SENHA TEMPORÁRIA e troca obrigatória no 1º login;
--   • "Esqueci meu PIN" do colaborador agora confirma por CÓDIGO enviado ao e-mail do cadastro.
-- Seguro rodar mais de uma vez (tudo com IF NOT EXISTS).

-- Senha temporária do gestor (quando true, o painel obriga criar uma nova senha antes de usar)
alter table public.gestores
  add column if not exists senha_provisoria boolean not null default false;

-- Código de redefinição de PIN do colaborador, enviado por e-mail
alter table public.colaboradores
  add column if not exists pin_reset_cod_hash    text,
  add column if not exists pin_reset_expira       timestamptz,
  add column if not exists pin_reset_tentativas   int not null default 0;
