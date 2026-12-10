import 'server-only';
import type { Db } from './supabase-admin';
import { ipDe, agenteDe } from './http';

export type Ator =
  | { tipo: 'gestor'; id: string; nome: string }
  | { tipo: 'colaborador'; id: string; nome: string }
  | { tipo: 'api'; id: string; nome: string }
  | { tipo: 'plataforma'; id: null; nome: string }
  | { tipo: 'sistema'; id: null; nome: string };

/** Grava na trilha de auditoria. Nunca derruba a operação principal. */
export async function auditar(
  db: Db,
  p: {
    empresaId: string | null;
    ator: Ator;
    acao: string;
    entidade?: string;
    entidadeId?: string | null;
    detalhes?: Record<string, unknown>;
    req?: Request;
  }
) {
  try {
    await db.from('auditoria').insert({
      empresa_id: p.empresaId,
      ator_tipo: p.ator.tipo,
      ator_id: p.ator.id,
      ator_nome: p.ator.nome,
      acao: p.acao,
      entidade: p.entidade ?? null,
      entidade_id: p.entidadeId ?? null,
      detalhes: p.detalhes ?? null,
      ip: p.req ? ipDe(p.req) : null,
      user_agent: p.req ? agenteDe(p.req) : null,
    });
  } catch (e) {
    console.error('Falha ao auditar', e);
  }
}

export const SISTEMA: Ator = { tipo: 'sistema', id: null, nome: 'Sistema' };
