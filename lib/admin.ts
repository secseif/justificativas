import 'server-only';
import type { Db } from './supabase-admin';
import { gestorDaRequisicao, type GestorCtx } from './gestor';
import { CARGOS_ADMIN } from './tipos';

/** Acesso à Administração: admin ou RH com visão da empresa inteira */
export async function adminDaRequisicao(db: Db, req: Request, somenteAdmin = false): Promise<{ ctx: GestorCtx } | { erro: string; status: number }> {
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return r;
  const eu = r.ctx.pessoas.find((p) => !p.delegado)!;
  if (!CARGOS_ADMIN.includes(r.ctx.cargo) || !eu.amplo) return { erro: 'Acesso restrito à administração.', status: 403 };
  if (somenteAdmin && r.ctx.cargo !== 'admin') return { erro: 'Somente o administrador pode alterar isto.', status: 403 };
  return r;
}

/** Garante que ids de setor/turno/gestor pertencem à empresa */
export async function refsDaEmpresa(db: Db, empresaId: string, refs: { tabela: string; id: unknown }[]) {
  for (const r of refs) {
    if (!r.id) continue;
    const { data } = await db.from(r.tabela).select('id').eq('id', r.id as string).eq('empresa_id', empresaId).maybeSingle();
    if (!data) return false;
  }
  return true;
}
