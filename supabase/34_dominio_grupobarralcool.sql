-- Liga o subdomínio grupobarralcool.thepoit.com à empresa Barralcool.
-- Depois disto:
--   • thepoit.com  -> site de apresentação (nenhuma empresa amarrada à raiz)
--   • thepoit.com/login -> tela genérica (digitar o apelido)
--   • grupobarralcool.thepoit.com -> login do colaborador da Barralcool
-- Rode no Supabase (SQL Editor).

update empresas
   set dominio = 'grupobarralcool.thepoit.com'
 where slug = 'barralcool';

-- Garante que NENHUMA empresa fique presa à raiz thepoit.com (senão a raiz não mostra o site):
update empresas set dominio = null where dominio = 'thepoit.com';

-- Conferência:
select nome, slug, dominio from empresas order by nome;
