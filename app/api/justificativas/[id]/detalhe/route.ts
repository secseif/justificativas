import { supabaseAdmin } from '@/lib/supabase-admin';
import { gestorDaRequisicao, podeVer } from '@/lib/gestor';
import { erro, ok, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Linha do tempo de uma justificativa: etapas de aprovação e comprovantes */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  if (!RE_UUID.test(id)) return erro('Inválido.');
  const { data: j } = await db
    .from('justificativas')
    .select('id, setor_id, area_id, turno_id, empresa_id, solicitante_nivel, colaborador_cracha')
    .eq('id', id)
    .eq('empresa_id', r.ctx.empresa.id)
    .maybeSingle();
  if (!j || !podeVer(r.ctx, j.setor_id, j.turno_id, j.area_id, j.solicitante_nivel ?? 0, j.colaborador_cracha)) return erro('Não encontrada.', 404);

  const [{ data: etapas }, { data: anexos }] = await Promise.all([
    db
      .from('aprovacoes')
      .select('nivel, decisao, comentario, criado_em, gestor_desc, gestor:gestores!aprovacoes_gestor_id_fkey(nome, cargo), titular:gestores!aprovacoes_em_nome_de_fkey(nome)')
      .eq('justificativa_id', id)
      .order('criado_em'),
    db.from('anexos').select('id, nome_original, tipo_mime, tamanho, conferido, conferido_em, enviado_em').eq('justificativa_id', id).order('enviado_em'),
  ]);
  return ok({ etapas: etapas ?? [], anexos: anexos ?? [] });
}
