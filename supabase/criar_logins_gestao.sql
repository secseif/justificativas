-- =====================================================================
--  OBSOLETO — NÃO USE
--  Este script era da primeira instalação. Ele colocava toda a gestão no setor
--  antigo "Produção - Biodiesel" (apagando a área certa) e redefinia as senhas.
--  Para criar ou corrigir gestores use:
--    - Administração > Gestão e acessos (no sistema), ou
--    - supabase/11_criar_gestao_biodiesel.sql (Barralcool · Biodiesel)
-- =====================================================================
do $$ begin
  raise exception 'Script obsoleto. Use Administração > Gestão e acessos ou o 11_criar_gestao_biodiesel.sql.';
end $$;
