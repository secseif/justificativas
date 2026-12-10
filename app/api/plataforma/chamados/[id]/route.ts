import { superadmin } from '@/lib/superadmin';
import { detalheChamado, lerImagens, responderComoSuporte } from '@/lib/suporte';
import { corpoJson, erro, ok, texto, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type Ctx = { params: Promise<{ id: string }> };

/** Conversa completa do chamado (marca como visto pelo suporte) */
export async function GET(req: Request, { params }: Ctx) {
  const s = await superadmin(req);
  if ('erro' in s) return erro(s.erro!, s.status);
  const { id } = await params;
  if (!RE_UUID.test(id)) return erro('Chamado inválido.', 404);
  await s.db.from('chamados').update({ novidade_suporte: false }).eq('id', id);
  const d = await detalheChamado(s.db, id, true);
  if (!d) return erro('Chamado não encontrado.', 404);
  return ok({ chamado: { ...d, novidade_suporte: false } });
}

/** Responder (texto + imagens) e/ou mudar a situação */
export async function POST(req: Request, { params }: Ctx) {
  const s = await superadmin(req);
  if ('erro' in s) return erro(s.erro!, s.status);
  const { id } = await params;
  if (!RE_UUID.test(id)) return erro('Chamado inválido.', 404);
  const b = await corpoJson(req);
  const imgs = lerImagens(b.imagens);
  if ('erro' in imgs) return erro(imgs.erro);
  try {
    const r = await responderComoSuporte(s.db, id, { texto: texto(b.mensagem, 4000), imagens: imgs, status: typeof b.status === 'string' ? b.status : null, notificar: b.notificar !== false });
    if ('erro' in r) return erro(r.erro, r.codigo);
  } catch (e) {
    return erro(e instanceof Error ? e.message : 'Falha ao responder.', 500);
  }
  return ok({ chamado: await detalheChamado(s.db, id, true) });
}
