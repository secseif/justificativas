import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { corpoJson, erro, ok, texto } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Lista as notificações do colaborador + quantas não lidas (para o sininho). */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  const { data } = await db
    .from('notificacoes')
    .select('id, tipo, titulo, corpo, url, lida, criado_em')
    .eq('colaborador_id', ctx.colab.id)
    .order('criado_em', { ascending: false })
    .limit(40);
  const { count } = await db
    .from('notificacoes')
    .select('id', { count: 'exact', head: true })
    .eq('colaborador_id', ctx.colab.id)
    .eq('lida', false);
  return NextResponse.json({ itens: data ?? [], naoLidas: count ?? 0 });
}

/** Marca como lida: uma (id) ou todas. */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  const b = await corpoJson(req);
  const id = texto(b.id, 40);
  let q = db.from('notificacoes').update({ lida: true }).eq('colaborador_id', ctx.colab.id).eq('lida', false);
  if (id) q = q.eq('id', id);
  await q;
  return ok();
}
