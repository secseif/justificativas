import 'server-only';
import type { Db } from './supabase-admin';

type Base = {
  empresaId: string;
  tipo: string;
  titulo: string;
  corpo?: string | null;
  url?: string | null;
  justificativaId?: string | null;
};

/** Guarda a notificação para os gestores verem no sininho (independente de push/e-mail). */
export async function notificarGestores(db: Db, gestorIds: string[], n: Base) {
  if (!gestorIds.length) return;
  const linhas = gestorIds.map((id) => ({
    empresa_id: n.empresaId,
    gestor_id: id,
    colaborador_id: null,
    tipo: n.tipo,
    titulo: n.titulo,
    corpo: n.corpo ?? null,
    url: n.url ?? '/painel',
    justificativa_id: n.justificativaId ?? null,
  }));
  const { error } = await db.from('notificacoes').insert(linhas);
  if (error) console.error('notif gestores', error);
}

/** Guarda a notificação para o colaborador ver no sininho. */
export async function notificarColaborador(db: Db, colaboradorId: string, n: Base) {
  const { error } = await db.from('notificacoes').insert({
    empresa_id: n.empresaId,
    colaborador_id: colaboradorId,
    gestor_id: null,
    tipo: n.tipo,
    titulo: n.titulo,
    corpo: n.corpo ?? null,
    url: n.url ?? '/',
    justificativa_id: n.justificativaId ?? null,
  });
  if (error) console.error('notif colaborador', error);
}
