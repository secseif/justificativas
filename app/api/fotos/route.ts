import { supabaseAdmin } from '@/lib/supabase-admin';
import { gestorDaRequisicao, podeVer } from '@/lib/gestor';
import { corpoJson, erro, ok, RE_UUID } from '@/lib/http';
import { urlsDasFotos } from '@/lib/cadastro';

export const dynamic = 'force-dynamic';

/** Fotos de perfil (links temporários) dos colaboradores que o gestor pode ver. Corpo: { ids: [colaborador_id] } */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const { ctx } = r;
  const b = await corpoJson(req);
  const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x) => RE_UUID.test(x)).slice(0, 200);
  if (!ids.length) return ok({ fotos: {} });
  const { data } = await db
    .from('colaboradores')
    .select('id, setor_id, area_id, turno_id, foto_caminho')
    .eq('empresa_id', ctx.empresa.id)
    .in('id', ids)
    .not('foto_caminho', 'is', null);
  const visiveis = (data ?? []).filter((c) => podeVer(ctx, c.setor_id, c.turno_id, c.area_id));
  const urls = await urlsDasFotos(db, visiveis.map((c) => c.foto_caminho as string), 3600);
  const fotos: Record<string, string> = {};
  for (const c of visiveis) {
    const u = urls.get(c.foto_caminho as string);
    if (u) fotos[c.id] = u;
  }
  return ok({ fotos });
}
