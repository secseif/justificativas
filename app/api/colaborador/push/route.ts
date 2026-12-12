import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { corpoJson, erro, ok, texto } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Registra este aparelho do colaborador para receber notificações push */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  const b = await corpoJson(req);
  const endpoint = texto(b.endpoint, 1000);
  const keys = (b.keys ?? {}) as Record<string, unknown>;
  if (!/^https:\/\//.test(endpoint) || !keys.p256dh || !keys.auth) return erro('Inscrição inválida.');
  await db
    .from('push_inscricoes')
    .upsert(
      { colaborador_id: ctx.colab.id, gestor_id: null, endpoint, p256dh: texto(keys.p256dh, 200), auth: texto(keys.auth, 100) },
      { onConflict: 'endpoint' }
    );
  return ok();
}

export async function DELETE(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  const b = await corpoJson(req);
  await db.from('push_inscricoes').delete().eq('colaborador_id', ctx.colab.id).eq('endpoint', texto(b.endpoint, 1000));
  return ok();
}
