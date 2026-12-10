import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { auditar } from '@/lib/auditoria';
import { erro, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Aceite de uma nova versão do termo LGPD */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  await db
    .from('colaboradores')
    .update({ termo_versao: ctx.empresa.termo_colaborador_versao, termo_aceito_em: new Date().toISOString() })
    .eq('id', ctx.colab.id);
  await auditar(db, {
    empresaId: ctx.empresa.id,
    ator: { tipo: 'colaborador', id: ctx.colab.id, nome: ctx.colab.nome },
    acao: 'lgpd.termo_aceito',
    detalhes: { versao: ctx.empresa.termo_colaborador_versao },
    req,
  });
  return ok();
}
