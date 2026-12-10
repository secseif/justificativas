-- =====================================================================
--  JUSTIFICATIVAS · 03 · PRIMEIRA EMPRESA E ADMINISTRADOR
--  Troque os valores entre [COLCHETES] e rode UMA vez.
--  Depois, todo o resto (setores, turnos, pessoas, regras) é feito na
--  tela Administração do painel.
-- =====================================================================

with nova as (
  insert into public.empresas (nome, slug, email_destino_padrao)
  values ('[NOME DA EMPRESA]', '[apelido-sem-espaco]', '[rh@suaempresa.com.br]')
  returning id
)
insert into public.gestores (empresa_id, nome, email, cargo)
select id, '[SEU NOME]', '[seu.email@suaempresa.com.br]', 'admin' from nova;

select public.preparar_empresa(id) from public.empresas where slug = '[apelido-sem-espaco]';

-- Agora crie o LOGIN deste administrador:
--   Authentication > Users > Add user > Create new user
--   e-mail: o mesmo acima · senha forte · marque "Auto Confirm User".
-- No primeiro acesso ao /painel ele vai configurar a verificação em duas etapas.
