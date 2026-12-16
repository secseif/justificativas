import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { mpConfigurado, consultarAssinatura } from '@/lib/mercadopago';
import { auditar, SISTEMA } from '@/lib/auditoria';

export const dynamic = 'force-dynamic';

/**
 * Webhook do Mercado Pago. Ao autorizar a assinatura, libera a empresa (situação = ativa).
 * Responde 200 sempre (o MP reenvia em caso de erro), mas só age quando confirma o status.
 */
export async function POST(req: Request) {
  if (!mpConfigurado()) return NextResponse.json({ ok: true });
  const db = supabaseAdmin();
  let id: string | undefined;
  try {
    const url = new URL(req.url);
    const body = (await req.json().catch(() => ({}))) as { type?: string; data?: { id?: string }; id?: string };
    const tipo = body.type || url.searchParams.get('type') || url.searchParams.get('topic');
    if (tipo && !String(tipo).includes('preapproval')) return NextResponse.json({ ok: true });
    id = body.data?.id || body.id || url.searchParams.get('id') || url.searchParams.get('data.id') || undefined;
  } catch {
    return NextResponse.json({ ok: true });
  }
  if (!id) return NextResponse.json({ ok: true });

  try {
    const a = await consultarAssinatura(id);
    const empresaId = a.external_reference;
    if (!empresaId || !a.status) return NextResponse.json({ ok: true });

    if (a.status === 'authorized') {
      await db
        .from('empresas')
        .update({ situacao: 'ativa', assinatura_id: id, assinatura_status: 'authorized', assinatura_em: new Date().toISOString(), piloto_fim: null, somente_leitura_desde: null, exclusao_em: null, aviso_exclusao_em: null })
        .eq('id', empresaId);
      await auditar(db, { empresaId, ator: SISTEMA, acao: 'assinatura.autorizada', entidade: 'empresa', entidadeId: empresaId, detalhes: { resumo: 'Assinatura autorizada no Mercado Pago: sistema liberado.' } });
    } else {
      await db.from('empresas').update({ assinatura_status: a.status }).eq('id', empresaId);
      if (a.status === 'cancelled' || a.status === 'paused')
        await auditar(db, { empresaId, ator: SISTEMA, acao: 'assinatura.alterada', entidade: 'empresa', entidadeId: empresaId, detalhes: { status: a.status } });
    }
  } catch (e) {
    console.error('mp webhook', e);
  }
  return NextResponse.json({ ok: true });
}
