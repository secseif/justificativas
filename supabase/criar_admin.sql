-- =====================================================================
--  LOGIN DE ADMINISTRADOR (acesso à aba Administração do painel)
--  Supabase > SQL Editor > New query > cole tudo > RUN
--  Use um e-mail DIFERENTE do seu login de analista.
--  (O e-mail é só o usuário de login; não precisa ser uma caixa que você lê.)
-- =====================================================================
do $$
declare
  v_apelido text := 'minha-empresa';
  v_nome    text := 'Administrador Justificativas';
  v_email   text := 'admin.justificativas@barralcool.com.br';   -- <<< troque se quiser
  v_senha   text := 'Glicerina@2026';                            -- <<< troque depois em "Minha conta"
  v_empresa uuid; v_uid uuid; v_gestor uuid;
begin
  perform set_config('search_path', 'public, extensions, auth', true);
  v_email := lower(v_email);

  select id into v_empresa from public.empresas where slug = v_apelido;
  if v_empresa is null then select id into v_empresa from public.empresas order by criado_em limit 1; end if;

  -- Login
  select id into v_uid from auth.users where lower(email) = v_email;
  if v_uid is null then
    v_uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
      email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
      crypt(v_senha, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
      jsonb_build_object('nome', v_nome), now(), now(), '', '', '', '', '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text,
      jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  else
    update auth.users set encrypted_password = crypt(v_senha, gen_salt('bf')), banned_until = null,
      email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = v_uid;
  end if;

  -- Cadastro como administrador (empresa inteira)
  select id into v_gestor from public.gestores where lower(email) = v_email;
  if v_gestor is null then
    insert into public.gestores (empresa_id, user_id, nome, email, cargo) values (v_empresa, v_uid, v_nome, v_email, 'admin');
  else
    update public.gestores set cargo = 'admin', ativo = true, user_id = v_uid where id = v_gestor;
    delete from public.gestor_escopos where gestor_id = v_gestor;
  end if;

  -- Desativa o administrador de exemplo do instalador, se ficou com o e-mail padrão
  update public.gestores set ativo = false
   where empresa_id = v_empresa and email = 'seu.email@minhaempresa.com.br' and lower(email) <> v_email;

  -- Nome da empresa (aparece no topo do app)
  update public.empresas set nome = 'Barralcool' where id = v_empresa and nome = 'Minha Empresa';

  raise notice 'Administrador pronto: % (entre em /painel)', v_email;
end $$;

select nome, email, cargo, ativo from public.gestores where cargo = 'admin' order by ativo desc;
