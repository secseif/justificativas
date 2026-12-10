import { supabaseAdmin } from '@/lib/supabase-admin';
import { autenticarApi } from '@/lib/apikey';
import { erro, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Setores e turnos da empresa */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const a = await autenticarApi(db, req, 'leitura');
  if ('erro' in a) return erro(a.erro, a.status);
  const [{ data: setores }, { data: turnos }] = await Promise.all([
    db.from('setores').select('id, nome, ativo').eq('empresa_id', a.empresaId).order('nome'),
    db.from('turnos').select('id, nome, inicio, fim, intervalo_min, ativo').eq('empresa_id', a.empresaId).order('nome'),
  ]);
  return ok({ setores: setores ?? [], turnos: turnos ?? [] });
}
