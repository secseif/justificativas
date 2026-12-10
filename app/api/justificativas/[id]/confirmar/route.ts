import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { gestorDaRequisicao } from '@/lib/gestor';
import { confirmarOcorrencia, ErroForaDaUnidade, ErroNegocio } from '@/lib/fluxo';
import { corpoJson, erro, ok, RE_UUID } from '@/lib/http';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Confirma como foi o dia de um aviso antecipado ("compareceu" ou "horario").
 * Serve para o colaborador (cookie/token) e para a gestão (login Supabase).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!RE_UUID.test(id)) return erro('Identificador inválido.');
  const db = supabaseAdmin();
  const b = await corpoJson(req);
  const comoGestor = /^Bearer\s+/i.test(req.headers.get('authorization') ?? '');
  try {
    if (comoGestor) {
      const r = await gestorDaRequisicao(db, req);
      if ('erro' in r) return erro(r.erro, r.status);
      return ok(await confirmarOcorrencia(db, r.ctx.empresa, id, { gestor: r.ctx }, b, req));
    }
    const ctx = await colabDaRequisicao(db, req);
    if (!ctx) return erro('Sessão expirada.', 401);
    return ok(await confirmarOcorrencia(db, ctx.empresa, id, { colab: ctx }, b, req));
  } catch (e) {
    if (e instanceof ErroForaDaUnidade) return NextResponse.json({ erro: e.message, fora: true }, { status: 428 });
    if (e instanceof ErroNegocio) return erro(e.message, e.status);
    console.error(e);
    return erro('Erro inesperado.', 500);
  }
}
