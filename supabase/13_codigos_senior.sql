-- =====================================================================
--  JUSTIFICATIVAS · 13 · CÓDIGOS DO SENIOR (preparação da integração)
--  Turnos:  A = 124 · B = 125 · C = 126   (código de horário/escala no Senior)
--  Motivos: campo para o código da SITUAÇÃO do Senior (preencher quando o DP informar)
--  Pode rodar de novo.
-- =====================================================================
alter table public.turnos  add column if not exists codigo_senior text;
alter table public.motivos add column if not exists codigo_senior text;
alter table public.empresas add column if not exists codigo_folga_senior text default '996';

do $$
declare
  v_apelido text := 'minha-empresa';
  v_empresa uuid;
  v text[];
begin
  select id into v_empresa from public.empresas where slug = v_apelido;
  if v_empresa is null then select id into v_empresa from public.empresas order by criado_em limit 1; end if;

  foreach v slice 1 in array array[['A','124'],['B','125'],['C','126']] loop
    insert into public.turnos (empresa_id, nome, codigo_senior) values (v_empresa, v[1], v[2])
    on conflict (empresa_id, nome) do update set codigo_senior = excluded.codigo_senior, ativo = true;
  end loop;
  update public.empresas set codigo_folga_senior = '996' where id = v_empresa;
end $$;

select nome as turno, codigo_senior, inicio, fim from public.turnos
 where empresa_id = (select id from public.empresas where slug = 'minha-empresa') and ativo order by nome;
