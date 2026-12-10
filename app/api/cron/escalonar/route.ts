import { supabaseAdmin } from '@/lib/supabase-admin';
import { bloqueioEscrita } from '@/lib/piloto';
import { cronAutorizado } from '@/lib/cron';
import { avisarPendente, type Just } from '@/lib/fluxo';
import { auditar, SISTEMA } from '@/lib/auditoria';
import type { Empresa } from '@/lib/empresa';
import { erro, ok } from '@/lib/http';
import { registrarRotina } from '@/lib/monitor';
import { prazo, prazoMs } from '@/lib/rotina-diaria';
import { enviarEmailsAgendados } from '@/lib/fluxo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Pendências paradas além do prazo da empresa sobem para supervisão/coordenação
 * (que passam a poder aprovar a etapa). Roda de hora em hora.
 */
export async function GET(req: Request) {
  if (!cronAutorizado(req)) return erro('Não autorizado.', 401);
  const db = supabaseAdmin();
  return ok(await registrarRotina('escalonar', () => escalonar(db, prazoMs(req, 45_000))));
}

async function escalonar(db: ReturnType<typeof supabaseAdmin>, ms: number) {
  const temTempo = prazo(ms);
  let adiadas = 0;
  const { data: empresas } = await db.from('empresas').select('*').eq('ativo', true);
  let escaladas = 0;
  for (const e of (empresas ?? []) as Empresa[]) {
    if (bloqueioEscrita(e)) continue;
    if (!temTempo()) {
      adiadas++;
      continue;
    }
    const limite = new Date(Date.now() - e.escalonamento_horas * 3600000).toISOString();
    const { data: pend } = await db
      .from('justificativas')
      .select('*')
      .eq('empresa_id', e.id)
      .eq('status', 'pendente')
      .is('escalado_em', null)
      .lte('criado_em', limite)
      .limit(500);
    for (const j of (pend ?? []) as Just[]) {
      const { data: marcada } = await db
        .from('justificativas')
        .update({ escalado_em: new Date().toISOString() })
        .eq('id', j.id)
        .is('escalado_em', null)
        .eq('status', 'pendente')
        .select('*')
        .maybeSingle();
      if (!marcada) continue;
      try {
        await avisarPendente(db, e, marcada as Just, true);
      } catch (x) {
        console.error('escalonar', x);
      }
      await auditar(db, { empresaId: e.id, ator: SISTEMA, acao: 'justificativa.escalada', entidade: 'justificativa', entidadeId: j.id, detalhes: { horas: e.escalonamento_horas } });
      escaladas++;
    }
  }
  let emails = 0;
  for (const e of (empresas ?? []) as Empresa[]) if (temTempo()) emails += await enviarEmailsAgendados(db, e, 200).catch(() => 0);
  return { escaladas, emails_agendados_enviados: emails, empresas_adiadas: adiadas };
}
