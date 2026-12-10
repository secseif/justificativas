import { supabaseAdmin } from '@/lib/supabase-admin';
import { gestorDaRequisicao } from '@/lib/gestor';
import { decidir, ErroNegocio } from '@/lib/fluxo';
import { corpoJson, erro, ok, texto, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Aprovar (ou recusar com um mesmo motivo) várias justificativas de uma vez.
 * Cada uma passa pelas mesmas regras da decisão individual (hierarquia, etapa, "aprovado por").
 */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const b = await corpoJson(req);
  const acao = b.acao === 'recusar' ? 'recusar' : b.acao === 'aprovar' ? 'aprovar' : null;
  const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map((x) => String(x)))].filter((x) => RE_UUID.test(x)) : [];
  if (!acao || !ids.length) return erro('Escolha as justificativas e a ação.');
  if (ids.length > 100) return erro('No máximo 100 por vez.');
  const comentario = texto(b.comentario, 1000);
  if (acao === 'recusar' && comentario.trim().length < 5) return erro('Escreva o motivo da recusa (todos vão receber o mesmo motivo).');

  const inicio = Date.now();
  const resultados: { id: string; ok: boolean; erro?: string; aviso?: string | null }[] = [];
  for (const id of ids) {
    if (Date.now() - inicio > 50000) {
      resultados.push({ id, ok: false, erro: 'Tempo esgotado; tente de novo com as restantes.' });
      continue;
    }
    try {
      const res = await decidir(db, r.ctx, id, acao, comentario, req, null, texto(b.obs_interna, 1000));
      resultados.push({ id, ok: true, aviso: res.aviso });
    } catch (e) {
      resultados.push({ id, ok: false, erro: e instanceof ErroNegocio ? e.message : 'Erro inesperado.' });
      if (!(e instanceof ErroNegocio)) console.error('lote', id, e);
    }
  }
  const okN = resultados.filter((x) => x.ok).length;
  return ok({ total: ids.length, sucesso: okN, falhas: ids.length - okN, resultados });
}
