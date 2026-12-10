import 'server-only';
import type { Db } from './supabase-admin';

/** true = pode seguir; false = passou do limite na janela */
export async function dentroDoLimite(db: Db, chave: string, max: number, janelaSeg: number) {
  const { data, error } = await db.rpc('consumir_limite', {
    p_chave: chave,
    p_max: max,
    p_janela_seg: janelaSeg,
  });
  if (error) {
    console.error('limite', error);
    return true; // não bloqueia por falha de infraestrutura
  }
  return data === true;
}
