import 'server-only';
import { createHmac } from 'crypto';
import type { Db } from './supabase-admin';

export const EVENTOS = [
  'justificativa.criada',
  'justificativa.aprovada',
  'justificativa.recusada',
  'justificativa.cancelada',
  'colaborador.cadastrado',
  'colaborador.validado',
] as const;

const ESPERAS_MIN = [5, 30, 120, 720, 1440]; // novas tentativas: 5 min, 30 min, 2 h, 12 h, 24 h

async function entregar(url: string, segredo: string, evento: string, payload: unknown) {
  const corpo = JSON.stringify({ evento, enviado_em: new Date().toISOString(), dados: payload });
  const ts = Math.floor(Date.now() / 1000).toString();
  const assinatura = createHmac('sha256', segredo).update(`${ts}.${corpo}`).digest('hex');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Justificativas-Evento': evento,
        'X-Justificativas-Timestamp': ts,
        'X-Justificativas-Assinatura': `sha256=${assinatura}`,
      },
      body: corpo,
      signal: ctrl.signal,
    });
    return { status: res.status, ok: res.ok, erro: res.ok ? null : (await res.text()).slice(0, 500) };
  } catch (e) {
    return { status: 0, ok: false, erro: String((e as Error).message).slice(0, 500) };
  } finally {
    clearTimeout(t);
  }
}

/** Dispara um evento para todos os webhooks da empresa inscritos nele */
export async function dispararEvento(db: Db, empresaId: string, evento: string, payload: unknown) {
  const { data: hooks } = await db
    .from('webhooks')
    .select('id, url, segredo, eventos')
    .eq('empresa_id', empresaId)
    .eq('ativo', true);
  for (const h of hooks ?? []) {
    if (!(h.eventos as string[]).includes(evento)) continue;
    const r = await entregar(h.url, h.segredo, evento, payload);
    await db.from('webhook_entregas').insert({
      webhook_id: h.id,
      evento,
      payload,
      status_http: r.status,
      tentativas: 1,
      entregue_em: r.ok ? new Date().toISOString() : null,
      proxima_tentativa: r.ok ? null : new Date(Date.now() + ESPERAS_MIN[0] * 60000).toISOString(),
      erro: r.erro,
    });
  }
}

/** Reenvia entregas que falharam (chamado pelas tarefas agendadas) */
export async function reentregarPendentes(db: Db) {
  const { data } = await db
    .from('webhook_entregas')
    .select('id, evento, payload, tentativas, webhooks(url, segredo, ativo)')
    .is('entregue_em', null)
    .not('proxima_tentativa', 'is', null)
    .lte('proxima_tentativa', new Date().toISOString())
    .limit(200);
  let entregues = 0;
  for (const e of data ?? []) {
    const h = (e as unknown as { webhooks: { url: string; segredo: string; ativo: boolean } | null }).webhooks;
    if (!h?.ativo) {
      await db.from('webhook_entregas').update({ proxima_tentativa: null, erro: 'webhook desativado' }).eq('id', e.id);
      continue;
    }
    const r = await entregar(h.url, h.segredo, e.evento, e.payload);
    const tent = e.tentativas + 1;
    const espera = ESPERAS_MIN[tent - 1];
    await db
      .from('webhook_entregas')
      .update({
        tentativas: tent,
        status_http: r.status,
        erro: r.erro,
        entregue_em: r.ok ? new Date().toISOString() : null,
        proxima_tentativa: r.ok || !espera ? null : new Date(Date.now() + espera * 60000).toISOString(),
      })
      .eq('id', e.id);
    if (r.ok) entregues++;
  }
  return entregues;
}

/** Formato público de uma justificativa para integrações (sem detalhes de saúde) */
export function justificativaParaIntegracao(
  j: Record<string, unknown>,
  extra: { setor?: string | null; matricula?: string | null; motivoSensivel?: boolean }
) {
  return {
    id: j.id,
    colaborador: {
      id: j.colaborador_id,
      nome: j.colaborador_nome,
      cracha: j.colaborador_cracha,
      matricula: extra.matricula ?? null,
    },
    setor: { id: j.setor_id, nome: extra.setor ?? null },
    turno: { id: j.turno_id, nome: j.turno_nome },
    data: j.data,
    tipo: j.tipo,
    situacao: j.situacao ?? null,
    hora_chegada: j.hora_chegada ?? null,
    hora_saida: j.hora_saida ?? null,
    hora_retorno: j.hora_retorno ?? null,
    hora_fim: j.hora_fim ?? null,
    horario_estimado: !!j.horario_estimado,
    minutos: j.minutos ?? null,
    categoria: j.categoria,
    motivo: extra.motivoSensivel ? null : j.motivo || null,
    modalidade: j.modalidade,
    status: j.status,
    decidido_em: j.decidido_em ?? null,
    criado_em: j.criado_em,
  };
}
