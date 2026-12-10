-- =====================================================================
--  JUSTIFICATIVAS · 15 · "APROVADO POR" COMPLETO + REGRA PADRÃO
--  1) Guarda quem decidiu como era na hora: nome · cargo · setor › área · turno
--  2) Justificativa de colaborador: qualquer faixa acima pode validar
--     (líder do turno, analista, coordenador, supervisor, gerente, diretor)
--  Pode rodar de novo.
-- =====================================================================
alter table public.justificativas add column if not exists decidido_por_desc text;
alter table public.aprovacoes     add column if not exists gestor_desc text;

-- Decisões antigas: preenche com nome e cargo de quem decidiu
update public.justificativas j
   set decidido_por_desc = g.nome || ' · ' || case g.cargo
         when 'lider' then 'Líder' when 'analista' then 'Analista' when 'coordenador' then 'Coordenador'
         when 'supervisor' then 'Supervisor' when 'gerente' then 'Gerente' when 'diretoria' then 'Diretor'
         when 'rh' then 'RH' else 'Administrador' end
  from public.gestores g
 where g.id = j.decidido_por and j.decidido_por_desc is null;

update public.aprovacoes a
   set gestor_desc = g.nome || ' · ' || case g.cargo
         when 'lider' then 'Líder' when 'analista' then 'Analista' when 'coordenador' then 'Coordenador'
         when 'supervisor' then 'Supervisor' when 'gerente' then 'Gerente' when 'diretoria' then 'Diretor'
         when 'rh' then 'RH' else 'Administrador' end
  from public.gestores g
 where g.id = a.gestor_id and a.gestor_desc is null;

-- Regra padrão (1 etapa): todos os cargos de liderança podem validar a justificativa do colaborador
update public.regras_aprovacao
   set cargos_nivel1 = array['lider','analista','coordenador','supervisor','gerente','diretoria']
 where cargos_nivel2 is null
   and cargos_nivel1 <@ array['lider','analista','coordenador','supervisor','gerente','diretoria']
   and array['lider','analista','supervisor','coordenador'] <@ cargos_nivel1;

alter table public.regras_aprovacao alter column cargos_nivel1
  set default array['lider','analista','coordenador','supervisor','gerente','diretoria'];

-- Pendentes de colaboradores (não de gestores) passam a aceitar todas as faixas
update public.justificativas
   set cargos_nivel1 = array['lider','analista','coordenador','supervisor','gerente','diretoria']
 where status = 'pendente' and solicitante_nivel = 0 and niveis_exigidos = 1
   and array['lider','analista','supervisor','coordenador'] <@ cargos_nivel1;

-- Faz a API enxergar as colunas novas na hora
notify pgrst, 'reload schema';

select nome, array_to_string(cargos_nivel1, ', ') as primeira_etapa, array_to_string(cargos_nivel2, ', ') as segunda_etapa
from public.regras_aprovacao order by nome;
