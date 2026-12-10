import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Campos que o app do colaborador mostra no histórico */
export const CAMPOS_HISTORICO =
  'id, data, tipo, situacao, hora_chegada, hora_saida, hora_retorno, hora_fim, horario_a_informar, horario_estimado, horario_confirmado_por, categoria, motivo, status, motivo_recusa, decidido_por_desc, decidido_em, previsto_chegada, previsto_saida, previsto_retorno, confirmacao, confirmado_por_desc, confirmado_em, ajuste_horario, declaracao, declaracao_horas, previsto_enviado_em, email_oficial_em, email_enviado, modalidade, exige_anexo, nivel_atual, niveis_exigidos, criado_em, anexos(id, nome_original, conferido)';

export const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Mês atual (AAAA-MM) no fuso da empresa — vira sozinho no dia 1º */
export function mesAtual(fuso = 'America/Cuiaba', agora = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit' }).formatToParts(agora);
  return `${p.find((x) => x.type === 'year')!.value}-${p.find((x) => x.type === 'month')!.value}`;
}

export function limitesDoMes(mes: string) {
  const [a, m] = mes.split('-').map(Number);
  const prox = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  return { de: `${mes}-01`, ate: `${prox}-01` };
}

/** Justificativas do colaborador em um mês (pela data da ocorrência) */
export async function historicoDoMes(db: SupabaseClient, colabId: string, mes: string) {
  const { de, ate } = limitesDoMes(mes);
  const { data } = await db
    .from('justificativas')
    .select(CAMPOS_HISTORICO)
    .eq('colaborador_id', colabId)
    .gte('data', de)
    .lt('data', ate)
    .order('data', { ascending: false })
    .order('criado_em', { ascending: false })
    .limit(300);
  return data ?? [];
}

/**
 * Fora do mês atual, o que ainda importa: de meses anteriores, o que está em andamento
 * (aguardando decisão ou ainda não foi ao RH); de meses seguintes, os avisos já feitos.
 */
export async function emAndamentoForaDoMes(db: SupabaseClient, colabId: string, mes: string) {
  const { de, ate } = limitesDoMes(mes);
  const [antes, depois] = await Promise.all([
    db.from('justificativas').select(CAMPOS_HISTORICO).eq('colaborador_id', colabId).lt('data', de)
      .or('status.eq.pendente,and(status.eq.aprovado,email_enviado.eq.false)')
      .order('data', { ascending: false }).limit(30),
    db.from('justificativas').select(CAMPOS_HISTORICO).eq('colaborador_id', colabId).gte('data', ate)
      .order('data', { ascending: false }).limit(30),
  ]);
  return [...(depois.data ?? []), ...(antes.data ?? [])];
}

/** Meses em que o colaborador tem justificativas (para o filtro), do mais recente ao mais antigo */
export async function mesesComHistorico(db: SupabaseClient, colabId: string) {
  const { data } = await db.from('justificativas').select('data').eq('colaborador_id', colabId).order('data', { ascending: false }).limit(2000);
  const cont = new Map<string, number>();
  for (const r of data ?? []) {
    const m = String(r.data).slice(0, 7);
    cont.set(m, (cont.get(m) ?? 0) + 1);
  }
  return [...cont.entries()].map(([mes, total]) => ({ mes, total }));
}
