-- 33_push_colaborador.sql
-- Notificações push no celular do COLABORADOR (além dos gestores) e lembrete de pendência.
-- Seguro rodar mais de uma vez.

-- push_inscricoes passa a aceitar colaborador (antes era só gestor)
alter table public.push_inscricoes alter column gestor_id drop not null;
alter table public.push_inscricoes add column if not exists colaborador_id uuid references public.colaboradores(id) on delete cascade;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'push_inscricoes_dono_chk') then
    alter table public.push_inscricoes add constraint push_inscricoes_dono_chk
      check ((gestor_id is not null) <> (colaborador_id is not null));
  end if;
end $$;
create index if not exists push_colab_idx on public.push_inscricoes (colaborador_id);

-- lembrete de "ainda não aprovada" enviado ao colaborador (uma vez por justificativa)
alter table public.justificativas add column if not exists lembrete_colab_em timestamptz;
