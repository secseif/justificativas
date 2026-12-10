-- =====================================================================
--  BARRALCOOL · CRIA A GESTÃO DO BIODIESEL (tudo em um)
--  1) Cria (ou corrige) o login de cada gestor — senha inicial Glicerina@2026
--  2) Cadastra na gestão com o cargo certo
--  3) Área de atuação: Biodiesel inteiro (Produção, Laboratório, Carregamento; todos os turnos)
--  4) Liga cada gestor ao próprio crachá (regra de hierarquia)
--  5) Reorganiza as justificativas pendentes que eles mesmos registraram
--  Supabase > SQL Editor > New query > cole tudo > RUN. Pode rodar de novo.
-- =====================================================================
do $$
declare
  v_apelido text := 'minha-empresa';
  v_senha   text := 'Glicerina@2026';
  --  nome                               e-mail de login                          cargo         crachá
  v_pessoas text[][] := array[
    ['Bernardo Schunke Franca',        'bernardo.franca@barralcool.com.br',     'supervisor', '133516'],
    ['Eliton da Silva Pereira',        'eliton.pereira@barralcool.com.br',      'analista',   '131337'],
    ['Mariolan Rodrigues',             'mariolan.rodrigues@barralcool.com.br',  'lider',      '136669'],
    ['Marco Antonio da Costa Junior',  'marco.junior@barralcool.com.br',        'lider',      '135355'],
    ['Marcos Cesar da Silva Almeida',  'marcos.almeida@barralcool.com.br',      'lider',      '138356']];
  v_empresa uuid; v_bio uuid; v_uid uuid; v_g uuid;
  v_nome text; v_email text; v_cargo text; v_cracha text; i int;
begin
  perform set_config('search_path', 'public, extensions, auth', true);

  select id into v_empresa from public.empresas where slug = v_apelido;
  if v_empresa is null then select id into v_empresa from public.empresas order by criado_em limit 1; end if;
  if v_empresa is null then raise exception 'Nenhuma empresa encontrada.'; end if;

  insert into public.setores (empresa_id, nome) values (v_empresa, 'Biodiesel')
  on conflict (empresa_id, nome) do update set ativo = true;
  select id into v_bio from public.setores where empresa_id = v_empresa and nome = 'Biodiesel';

  for i in 1 .. array_length(v_pessoas, 1) loop
    v_nome := v_pessoas[i][1]; v_email := lower(v_pessoas[i][2]); v_cargo := v_pessoas[i][3]; v_cracha := v_pessoas[i][4];

    -- 1) Login
    select id into v_uid from auth.users where lower(email) = v_email;
    if v_uid is null then
      v_uid := gen_random_uuid();
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values (
        '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
        crypt(v_senha, gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', jsonb_build_object('nome', v_nome), now(), now(),
        '', '', '', '', '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), v_uid, v_uid::text,
              jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
              'email', now(), now(), now());
    else
      update auth.users
         set encrypted_password = crypt(v_senha, gen_salt('bf')),
             email_confirmed_at = coalesce(email_confirmed_at, now()), banned_until = null, updated_at = now()
       where id = v_uid;
    end if;

    -- 2) Gestão (o crachá fica só com esta pessoa)
    update public.gestores set cracha = null where empresa_id = v_empresa and cracha = v_cracha and lower(email) <> v_email;
    select id into v_g from public.gestores where lower(email) = v_email;
    if v_g is null then
      insert into public.gestores (empresa_id, user_id, nome, email, cargo, cracha, ativo)
      values (v_empresa, v_uid, v_nome, v_email, v_cargo, v_cracha, true) returning id into v_g;
    else
      update public.gestores
         set empresa_id = v_empresa, user_id = v_uid, nome = v_nome, cracha = v_cracha, ativo = true,
             cargo = case when cargo = 'admin' then cargo else v_cargo end
       where id = v_g;
    end if;

    -- 3) Área de atuação: Biodiesel inteiro
    delete from public.gestor_escopos where gestor_id = v_g;
    insert into public.gestor_escopos (gestor_id, setor_id, area_id, turno_id) values (v_g, v_bio, null, null);

    raise notice 'OK: % (%) · crachá % · login %', v_nome, v_cargo, v_cracha, v_email;
  end loop;

  -- 5) Pendentes registradas por gestores seguem a hierarquia
  update public.justificativas j
     set solicitante_cargo = g.cargo,
         solicitante_nivel = case g.cargo when 'lider' then 1 when 'analista' then 2 when 'coordenador' then 3 when 'supervisor' then 4 when 'gerente' then 5 else 6 end,
         cargos_nivel1 = case g.cargo
                           when 'lider'       then array['analista','coordenador','supervisor','gerente','diretoria']
                           when 'analista'    then array['coordenador','supervisor','gerente','diretoria']
                           when 'coordenador' then array['supervisor','gerente','diretoria']
                           when 'supervisor'  then array['gerente','diretoria']
                           else array['diretoria'] end,
         cargos_nivel2 = null, niveis_exigidos = 1, nivel_atual = 1
    from public.gestores g
   where j.empresa_id = v_empresa and j.status = 'pendente'
     and g.empresa_id = v_empresa and g.cracha = j.colaborador_cracha and g.ativo
     and g.cargo in ('lider','analista','coordenador','supervisor','gerente');
end $$;

-- Conferência
select g.nome, g.email, g.cargo, g.cracha,
       coalesce(string_agg(s.nome || coalesce(' › ' || a.nome, ' (todas as áreas)'), ', '), 'empresa inteira') as atua_em,
       (u.id is not null) as tem_login
from public.gestores g
left join public.gestor_escopos e on e.gestor_id = g.id
left join public.setores s on s.id = e.setor_id
left join public.areas a on a.id = e.area_id
left join auth.users u on lower(u.email) = lower(g.email)
where g.ativo
group by g.nome, g.email, g.cargo, g.cracha, u.id
order by g.cargo, g.nome;
