import { supabaseAdmin } from '@/lib/supabase-admin';
import { gestorDaRequisicao } from '@/lib/gestor';
import { decidir, ErroNegocio } from '@/lib/fluxo';
import { corpoJson, erro, ok, texto, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Aprovar ou recusar (uma etapa). Só a primeira decisão de cada etapa vale. */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const b = await corpoJson(req);
  const id = texto(b.id, 40);
  const acao = b.acao === 'recusar' ? 'recusar' : b.acao === 'aprovar' ? 'aprovar' : null;
  if (!RE_UUID.test(id) || !acao) return erro('Pedido inválido.');
  try {
    const horas = b.horas && typeof b.horas === 'object' ? (b.horas as Record<string, unknown>) : null;
    const res = await decidir(db, r.ctx, id, acao, texto(b.comentario, 1000), req, horas, texto(b.obs_interna, 1000));
    return ok(res);
  } catch (e) {
    if (e instanceof ErroNegocio) return erro(e.message, e.status);
    console.error(e);
    return erro('Erro inesperado.', 500);
  }
}
