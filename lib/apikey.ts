import 'server-only';
import { createHash, randomBytes } from 'crypto';
import type { Db } from './supabase-admin';
import { dentroDoLimite } from './limites';

export const ESCOPOS_API = {
  leitura: 'Ler justificativas, setores e colaboradores',
  cadastro: 'Criar/atualizar setores, turnos e colaboradores (sincronização com ERP/folha)',
  ponto: 'Marcar justificativas como lançadas no ponto',
} as const;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export function gerarChave() {
  const prefixo = randomBytes(5).toString('hex');
  const segredo = randomBytes(24).toString('base64url');
  const chave = `jst_${prefixo}_${segredo}`;
  return { chave, prefixo, hash: sha(chave) };
}

export type ApiCtx = { empresaId: string; chaveId: string; nome: string; escopos: string[] };

export async function autenticarApi(db: Db, req: Request, escopo: keyof typeof ESCOPOS_API): Promise<ApiCtx | { erro: string; status: number }> {
  const chave = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const m = chave.match(/^jst_([0-9a-f]{10})_[A-Za-z0-9_-]{20,}$/);
  if (!m) return { erro: 'Chave de API ausente ou inválida.', status: 401 };
  const { data } = await db
    .from('api_chaves')
    .select('id, empresa_id, nome, hash, escopos, revogada_em, empresas(ativo)')
    .eq('prefixo', m[1])
    .maybeSingle();
  const empresaAtiva = (data as unknown as { empresas: { ativo: boolean } | null } | null)?.empresas?.ativo;
  if (!data || data.revogada_em || data.hash !== sha(chave) || !empresaAtiva)
    return { erro: 'Chave de API inválida ou revogada.', status: 401 };
  if (!(data.escopos as string[]).includes(escopo))
    return { erro: `Esta chave não tem permissão "${escopo}".`, status: 403 };
  if (!(await dentroDoLimite(db, `api:${data.id}`, 600, 60)))
    return { erro: 'Limite de 600 requisições por minuto excedido.', status: 429 };
  await db.from('api_chaves').update({ ultimo_uso: new Date().toISOString() }).eq('id', data.id);
  return { empresaId: data.empresa_id, chaveId: data.id, nome: data.nome, escopos: data.escopos };
}
