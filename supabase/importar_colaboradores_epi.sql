-- =====================================================================
--  IMPORTAR COLABORADORES — lista "Distribuição de EPI 01.05 a 25.09.2026"
--  21 colaboradores (crachá + nome).
--
--  COMO USAR: Supabase > SQL Editor > New query > cole tudo > RUN
--  Rode DEPOIS do instalar_tudo.sql. Pode rodar de novo sem duplicar
--  (se o crachá já existir, só atualiza o nome).
--
--  Como a lista não tem setor, turno nem data de nascimento:
--   - todos entram no setor "A definir" e no turno "A definir";
--   - ajuste depois em Administração > Colaboradores (ou reimporte a
--     planilha completa com setor, turno e nascimento);
--   - o PRIMEIRO ACESSO (criar PIN) só funciona depois que a data de
--     nascimento for cadastrada.
--  Ficou de fora: WEVERTON MARTINS SOUZA (sem crachá na lista).
-- =====================================================================
do $$
declare
  v_apelido text := 'minha-empresa';   -- <<< o mesmo apelido usado no instalar_tudo.sql
  v_empresa uuid; v_setor uuid; v_turno uuid; n int;
begin
  select id into v_empresa from public.empresas where slug = v_apelido;
  if v_empresa is null then
    select id into v_empresa from public.empresas order by criado_em limit 1;
  end if;
  if v_empresa is null then
    raise exception 'Nenhuma empresa encontrada. Rode primeiro o instalar_tudo.sql.';
  end if;

  insert into public.setores (empresa_id, nome) values (v_empresa, 'A definir')
  on conflict (empresa_id, nome) do nothing;
  select id into v_setor from public.setores where empresa_id = v_empresa and nome = 'A definir';

  insert into public.turnos (empresa_id, nome) values (v_empresa, 'A definir')
  on conflict (empresa_id, nome) do nothing;
  select id into v_turno from public.turnos where empresa_id = v_empresa and nome = 'A definir';

  insert into public.colaboradores (empresa_id, cracha, nome, setor_id, turno_id)
  select v_empresa, x.cracha, x.nome, v_setor, v_turno
  from (values
    ('130163', 'Joana Renata Santos Veloso'),
    ('131337', 'Eliton da Silva Pereira'),
    ('133516', 'Bernardo Schunke Franca'),
    ('113489', 'Ricardo Franciel da Silva Santos'),
    ('135355', 'Marco Antonio da Costa Junior'),
    ('136025', 'Rubens Faxo'),
    ('136074', 'Jaime da Gama Silva'),
    ('136669', 'Mariolan Rodrigues'),
    ('136839', 'Gabriel Jhonata dos Reis Costa'),
    ('137066', 'Nilcimar da Silva'),
    ('137390', 'Kathleen Rafaely Meira Passos'),
    ('137418', 'Luiz Carlos Silva Pereira de Souza'),
    ('138356', 'Marcos Cesar da Silva Almeida'),
    ('138370', 'Rainy Cano Sampaio'),
    ('138915', 'Ingrid Luana'),
    ('139555', 'Camila Vitória'),
    ('139579', 'Diogo Alvez'),
    ('141460', 'Yuri Souza da Silva'),
    ('141847', 'Jean Maciel Rondom'),
    ('141951', 'Felipe Will'),
    ('143571', 'Jose Madson Lira da Silva')
  ) as x(cracha, nome)
  on conflict (empresa_id, cracha) do update set nome = excluded.nome;

  get diagnostics n = row_count;
  raise notice '% colaboradores importados/atualizados.', n;
end $$;

-- Conferência
select c.cracha, c.nome, s.nome as setor, t.nome as turno
from public.colaboradores c
join public.setores s on s.id = c.setor_id
join public.turnos t on t.id = c.turno_id
order by c.nome;
