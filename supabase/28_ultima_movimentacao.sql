-- =====================================================================
-- 28 · Última movimentação (Histórico ordenado pelo que acabou de acontecer)
-- Muda sozinha quando a justificativa é enviada, aprovada, confirmada, recusada,
-- quando o e-mail sai ou o horário é ajustado.
-- Rode depois do 27. Pode rodar mais de uma vez.
-- =====================================================================
alter table public.justificativas add column if not exists atualizado_em timestamptz;

update public.justificativas
   set atualizado_em = greatest(criado_em, decidido_em, confirmado_em, email_oficial_em, horario_confirmado_em, previsto_enviado_em, escalado_em)
 where atualizado_em is null;

alter table public.justificativas alter column atualizado_em set default now();
alter table public.justificativas alter column atualizado_em set not null;
create index if not exists just_atualizado_idx on public.justificativas (empresa_id, atualizado_em desc);

create or replace function public.just_movimentacao()
returns trigger language plpgsql as $$
begin
  if (new.status, new.nivel_atual, new.confirmacao, new.declaracao, new.email_enviado, new.email_extra_pendente, new.email_erro,
      new.hora_chegada, new.hora_saida, new.hora_retorno, new.hora_fim, new.ajuste_horario, new.escalado_em, new.previsto_enviado_em)
     is distinct from
     (old.status, old.nivel_atual, old.confirmacao, old.declaracao, old.email_enviado, old.email_extra_pendente, old.email_erro,
      old.hora_chegada, old.hora_saida, old.hora_retorno, old.hora_fim, old.ajuste_horario, old.escalado_em, old.previsto_enviado_em) then
    new.atualizado_em := now();
  end if;
  return new;
end $$;
drop trigger if exists just_movimentacao on public.justificativas;
create trigger just_movimentacao before update on public.justificativas
  for each row execute function public.just_movimentacao();

insert into public.versoes_banco (numero) values (28) on conflict do nothing;
notify pgrst, 'reload schema';
select (select max(numero) from public.versoes_banco) as versao_do_banco;
