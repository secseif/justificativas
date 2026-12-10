import { supabaseAdmin } from '@/lib/supabase-admin';
import { bloqueioEscrita } from '@/lib/piloto';
import { gestorDaRequisicao, podeVer } from '@/lib/gestor';
import { auditar } from '@/lib/auditoria';
import { corpoJson, erro, ok, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';

async function carregar(req: Request, id: string) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return { resposta: erro(r.erro, r.status) };
  if (!RE_UUID.test(id)) return { resposta: erro('Anexo inválido.') };
  const { data: a } = await db
    .from('anexos')
    .select('id, caminho, nome_original, empresa_id, justificativa_id, justificativas(setor_id, area_id, turno_id, solicitante_nivel, colaborador_cracha)')
    .eq('id', id)
    .eq('empresa_id', r.ctx.empresa.id)
    .maybeSingle();
  const j = (a as unknown as { justificativas: { setor_id: string; area_id: string | null; turno_id: string; solicitante_nivel: number | null; colaborador_cracha: string } | null } | null)?.justificativas;
  if (!a || !j || !podeVer(r.ctx, j.setor_id, j.turno_id, j.area_id, j.solicitante_nivel ?? 0, j.colaborador_cracha)) return { resposta: erro('Anexo não encontrado.', 404) };
  // Atestados são dados de saúde: líder só abre se a empresa permitir
  const soLider = r.ctx.pessoas.every((p) => p.cargo === 'lider');
  if (soLider && !r.ctx.empresa.lider_ve_anexos)
    return { resposta: erro('Seu perfil não tem acesso a comprovantes. O RH e a supervisão conseguem abrir.', 403) };
  return { db, ctx: r.ctx, a };
}

/** Link temporário (2 min) para abrir o comprovante — fica registrado na auditoria */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await carregar(req, id);
  if ('resposta' in c) return c.resposta;
  const { data, error } = await c.db.storage.from('anexos').createSignedUrl(c.a.caminho, 120, { download: c.a.nome_original });
  if (error || !data) return erro('Arquivo indisponível.', 404);
  await auditar(c.db, { empresaId: c.ctx.empresa.id, ator: { tipo: 'gestor', id: c.ctx.id, nome: c.ctx.nome }, acao: 'anexo.visualizado', entidade: 'justificativa', entidadeId: c.a.justificativa_id, detalhes: { anexo: c.a.id }, req });
  return ok({ url: data.signedUrl });
}

/** Marcar como conferido */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await carregar(req, id);
  if ('resposta' in c) return c.resposta;
  const bl = bloqueioEscrita(c.ctx.empresa);
  if (bl) return erro(bl, 423);
  const b = await corpoJson(req);
  const conferido = b.conferido === true;
  await c.db
    .from('anexos')
    .update({ conferido, conferido_por: conferido ? c.ctx.id : null, conferido_em: conferido ? new Date().toISOString() : null })
    .eq('id', c.a.id);
  await auditar(c.db, { empresaId: c.ctx.empresa.id, ator: { tipo: 'gestor', id: c.ctx.id, nome: c.ctx.nome }, acao: conferido ? 'anexo.conferido' : 'anexo.desconferido', entidade: 'justificativa', entidadeId: c.a.justificativa_id, req });
  return ok();
}
