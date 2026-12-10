import { supabaseAdmin } from '@/lib/supabase-admin';
import { autenticarApi } from '@/lib/apikey';
import { auditar } from '@/lib/auditoria';
import { erro, ok, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** O sistema de ponto confirma que lançou o abono/ocorrência */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = supabaseAdmin();
  const a = await autenticarApi(db, req, 'ponto');
  if ('erro' in a) return erro(a.erro, a.status);
  if (!RE_UUID.test(id)) return erro('Id inválido.');
  const { data } = await db
    .from('justificativas')
    .update({ sincronizado_ponto_em: new Date().toISOString() })
    .eq('id', id)
    .eq('empresa_id', a.empresaId)
    .select('id')
    .maybeSingle();
  if (!data) return erro('Justificativa não encontrada.', 404);
  await auditar(db, { empresaId: a.empresaId, ator: { tipo: 'api', id: a.chaveId, nome: a.nome }, acao: 'ponto.sincronizado', entidade: 'justificativa', entidadeId: id, req });
  return ok();
}
