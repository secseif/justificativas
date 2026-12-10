-- =====================================================================
-- 25 · Horário coerente com o turno + motivo "Hora extra / convocação"
-- O sistema avisa quando o horário não combina com o turno (ex.: turno B
-- 15:00–23:20 e "chegada atrasada" às 07:50) e sugere o tipo certo.
-- Se a pessoa confirmar mesmo assim, o pedido fica marcado para a liderança.
-- Rode depois do 24. Pode rodar mais de uma vez.
-- =====================================================================
alter table public.justificativas add column if not exists fora_do_turno boolean not null default false;

-- Motivo novo nas empresas que já existem
insert into public.motivos (empresa_id, nome, sensivel, exige_anexo, ordem)
select id, 'Hora extra / convocação', false, false, 8 from public.empresas
on conflict do nothing;

-- E nas próximas empresas
create or replace function public.preparar_empresa(p_empresa uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into motivos (empresa_id, nome, sensivel, exige_anexo, ordem) values
    (p_empresa, 'Saúde / consulta médica',        true,  true,  1),
    (p_empresa, 'Saúde de familiar',              true,  false, 2),
    (p_empresa, 'Transporte / trânsito',          false, false, 3),
    (p_empresa, 'Assuntos pessoais / documentos', false, false, 4),
    (p_empresa, 'Estudos / prova',                false, false, 5),
    (p_empresa, 'Problema em casa / emergência',  false, false, 6),
    (p_empresa, 'Luto',                           false, false, 7),
    (p_empresa, 'Hora extra / convocação',        false, false, 8),
    (p_empresa, 'Outro',                          false, false, 99)
  on conflict do nothing;
  insert into regras_aprovacao (empresa_id, nome, cargos_nivel1)
  select p_empresa, 'Padrão: qualquer liderança acima do colaborador (líder, analista, coordenador, supervisor, gerente ou diretor)',
         array['lider','analista','coordenador','supervisor','gerente','diretoria']
  where not exists (select 1 from regras_aprovacao where empresa_id = p_empresa);
end $$;
revoke execute on function public.preparar_empresa(uuid) from public, anon, authenticated;

insert into public.versoes_banco (numero) values (25) on conflict do nothing;
notify pgrst, 'reload schema';
select (select max(numero) from public.versoes_banco) as versao_do_banco;
