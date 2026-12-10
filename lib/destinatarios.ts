import 'server-only';
import type { Db } from './supabase-admin';
import { CARGOS_AMPLOS } from './tipos';

export type Destinatario = {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  cargo: string;
  notif_email: boolean;
  notif_push: boolean;
  notif_whatsapp: boolean;
};

type G = Destinatario & { gestor_escopos: { setor_id: string; area_id: string | null; turno_id: string | null }[] };

/**
 * Gestores com um dos `cargos` que cobrem o setor/área/turno — mais os substitutos
 * de quem estiver ausente hoje (delegação).
 */
export async function gestoresQueCobrem(
  db: Db,
  empresaId: string,
  setorId: string,
  turnoId: string,
  cargos: string[],
  areaId: string | null = null
): Promise<Destinatario[]> {
  const { data } = await db
    .from('gestores')
    .select('id, nome, email, telefone, cargo, notif_email, notif_push, notif_whatsapp, gestor_escopos(setor_id, area_id, turno_id)')
    .eq('empresa_id', empresaId)
    .eq('ativo', true);
  const todos = (data ?? []) as G[];

  const cobre = (g: G) =>
    (CARGOS_AMPLOS.includes(g.cargo) && g.gestor_escopos.length === 0) ||
    g.gestor_escopos.some(
      (e) => e.setor_id === setorId && (!e.area_id || !areaId || e.area_id === areaId) && (!e.turno_id || e.turno_id === turnoId)
    );

  const alvo = todos.filter((g) => cargos.includes(g.cargo) && cobre(g));

  const hoje = new Date().toISOString().slice(0, 10);
  const { data: dels } = await db
    .from('delegacoes')
    .select('gestor_id, substituto_id')
    .eq('empresa_id', empresaId)
    .lte('inicio', hoje)
    .gte('fim', hoje);

  const ids = new Set(alvo.map((g) => g.id));
  for (const d of dels ?? []) {
    if (ids.has(d.gestor_id)) {
      const sub = todos.find((g) => g.id === d.substituto_id);
      if (sub && !ids.has(sub.id)) {
        alvo.push(sub);
        ids.add(sub.id);
      }
    }
  }
  return alvo.map(({ gestor_escopos: _x, ...resto }) => resto);
}
