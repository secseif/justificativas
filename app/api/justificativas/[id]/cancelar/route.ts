import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { cancelar, ErroNegocio } from '@/lib/fluxo';
import { erro, ok, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!RE_UUID.test(id)) return erro('Identificador inválido.');
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  try {
    await cancelar(db, ctx, id, req);
    return ok();
  } catch (e) {
    if (e instanceof ErroNegocio) return erro(e.message, e.status);
    return erro('Erro inesperado.', 500);
  }
}
