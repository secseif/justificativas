import { supabaseAdmin } from '@/lib/supabase-admin';
import { empresaPorSlug } from '@/lib/empresa';
import { quiosqueDaRequisicao } from '@/lib/presenca';
import { erro, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Este aparelho é um quiosque cadastrado? (a chave vem no cabeçalho x-quiosque) */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get('empresa') ?? '';
  const db = supabaseAdmin();
  const e = await empresaPorSlug(db, slug);
  if (!e) return erro('Empresa não encontrada.', 404);
  const q = await quiosqueDaRequisicao(db, req, e.id);
  return ok({ quiosque: q ? q.nome : null });
}
