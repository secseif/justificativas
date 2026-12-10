import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { erro, ok } from '@/lib/http';
import { historicoDoMes, RE_MES } from '@/lib/historico-colab';

export const dynamic = 'force-dynamic';

/** Histórico do colaborador em um mês escolhido no filtro (?mes=AAAA-MM) */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  if (ctx.quiosque) return erro('No quiosque aparecem só as últimas justificativas.', 403);
  const mes = new URL(req.url).searchParams.get('mes') ?? '';
  if (!RE_MES.test(mes)) return erro('Mês inválido.');
  return ok({ mes, historico: await historicoDoMes(db, ctx.colab.id, mes) });
}
