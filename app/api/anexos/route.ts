import { randomUUID } from 'crypto';
import { bloqueioEscrita } from '@/lib/piloto';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { auditar } from '@/lib/auditoria';
import { dentroDoLimite } from '@/lib/limites';
import { corpoJson, erro, ok, texto, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';

const TIPOS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_POR_JUSTIFICATIVA = 5;

async function contexto(req: Request, justId: string) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return { erro: erro('Sessão expirada.', 401) };
  const bl = bloqueioEscrita(ctx.empresa);
  if (bl) return { erro: erro(bl, 423) };
  if (!RE_UUID.test(justId)) return { erro: erro('Justificativa inválida.') };
  const { data: j } = await db
    .from('justificativas')
    .select('id, status, empresa_id')
    .eq('id', justId)
    .eq('colaborador_id', ctx.colab.id)
    .maybeSingle();
  if (!j || !['pendente', 'aprovado'].includes(j.status)) return { erro: erro('Justificativa não encontrada.', 404) };
  const { count } = await db.from('anexos').select('id', { count: 'exact', head: true }).eq('justificativa_id', justId);
  return { db, ctx, j, qtd: count ?? 0 };
}

/**
 * POST { etapa: 'preparar', justificativa_id, tipo, tamanho } -> URL assinada para envio direto ao Storage
 * POST { etapa: 'confirmar', justificativa_id, caminho, nome, tipo, tamanho } -> registra o anexo
 */
export async function POST(req: Request) {
  const b = await corpoJson(req);
  const c = await contexto(req, texto(b.justificativa_id, 40));
  if ('erro' in c) return c.erro;
  const { db, ctx, j, qtd } = c;

  const tipo = texto(b.tipo, 60);
  const tamanho = Number(b.tamanho);
  if (!TIPOS[tipo]) return erro('Envie foto (JPG, PNG, WEBP, HEIC) ou PDF.');
  if (!(tamanho > 0 && tamanho <= MAX_BYTES)) return erro('Arquivo acima de 8 MB.');
  if (qtd >= MAX_POR_JUSTIFICATIVA) return erro(`Máximo de ${MAX_POR_JUSTIFICATIVA} arquivos por justificativa.`);

  if (b.etapa === 'preparar') {
    if (!(await dentroDoLimite(db, `anexo:${ctx.colab.id}`, 20, 3600))) return erro('Muitos envios. Aguarde.', 429);
    const caminho = `${ctx.empresa.id}/${j.id}/${randomUUID()}.${TIPOS[tipo]}`;
    const { data, error } = await db.storage.from('anexos').createSignedUploadUrl(caminho);
    if (error || !data) return erro('Não foi possível preparar o envio.', 500);
    return ok({ caminho, token: data.token });
  }

  if (b.etapa === 'confirmar') {
    const caminho = texto(b.caminho, 200);
    if (!caminho.startsWith(`${ctx.empresa.id}/${j.id}/`)) return erro('Caminho inválido.');
    const pasta = caminho.slice(0, caminho.lastIndexOf('/'));
    const arquivo = caminho.slice(caminho.lastIndexOf('/') + 1);
    const { data: lista } = await db.storage.from('anexos').list(pasta, { search: arquivo });
    const obj = (lista ?? []).find((o) => o.name === arquivo);
    if (!obj) return erro('Arquivo não chegou. Tente enviar de novo.');
    const real = Number((obj.metadata as { size?: number } | null)?.size ?? tamanho);
    const nome = texto(b.nome, 120).replace(/[^\p{L}\p{N} ._()-]/gu, '_') || `anexo.${TIPOS[tipo]}`;
    const { data: an, error } = await db
      .from('anexos')
      .insert({ empresa_id: ctx.empresa.id, justificativa_id: j.id, caminho, nome_original: nome, tipo_mime: tipo, tamanho: real })
      .select('id')
      .single();
    if (error) return erro('Não foi possível registrar o anexo.', 500);
    await auditar(db, { empresaId: ctx.empresa.id, ator: { tipo: 'colaborador', id: ctx.colab.id, nome: ctx.colab.nome }, acao: 'anexo.enviado', entidade: 'justificativa', entidadeId: j.id, detalhes: { anexo: an.id }, req });
    return ok({ id: an.id });
  }
  return erro('Etapa inválida.');
}
