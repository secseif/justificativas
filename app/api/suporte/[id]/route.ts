import { supabaseAdmin } from '@/lib/supabase-admin';
import { dentroDoLimite } from '@/lib/limites';
import { avisarSuporte, detalheChamado, lerImagens, podeVerChamado, registrarMensagem, solicitante } from '@/lib/suporte';
import { corpoJson, erro, ipDe, ok, texto, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type Ctx = { params: Promise<{ id: string }> };

/** Conversa do chamado (quem abriu ou RH/administração da empresa) */
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!RE_UUID.test(id)) return erro('Chamado inválido.', 404);
  const db = supabaseAdmin();
  const s = await solicitante(db, req);
  const c = await podeVerChamado(db, s, id);
  if (!c) return erro('Chamado não encontrado.', 404);
  const souAutor = (s.gestorId && c.autor_gestor_id === s.gestorId) || (s.colabId && c.autor_colaborador_id === s.colabId);
  if (souAutor) await db.from('chamados').update({ novidade_cliente: false }).eq('id', id);
  const d = await detalheChamado(db, id);
  return ok({ chamado: d ? { ...d, novidade_cliente: false } : null, podeResponder: !!souAutor || s.veEmpresa });
}

/** Nova mensagem do cliente (texto e até 3 imagens). Reabre o chamado se estava resolvido. */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!RE_UUID.test(id)) return erro('Chamado inválido.', 404);
  const db = supabaseAdmin();
  if (!(await dentroDoLimite(db, `suporte-msg:${ipDe(req)}`, 30, 3600))) return erro('Muitas mensagens em pouco tempo. Aguarde um pouco.', 429);
  const s = await solicitante(db, req);
  const c = await podeVerChamado(db, s, id);
  if (!c) return erro('Chamado não encontrado.', 404);
  const b = await corpoJson(req);
  const msg = texto(b.mensagem, 4000);
  const imgs = lerImagens(b.imagens);
  if ('erro' in imgs) return erro(imgs.erro);
  if (msg.length < 2 && !imgs.length) return erro('Escreva a mensagem ou anexe uma imagem.');
  try {
    await registrarMensagem(db, c, { tipo: 'cliente', nome: s.nome }, msg || '(imagem)', imgs);
  } catch (e) {
    return erro(e instanceof Error ? e.message : 'Falha ao enviar.', 500);
  }
  const reaberto = c.status === 'resolvido';
  await db.from('chamados').update({ status: reaberto ? 'aberto' : c.status, ultima_atividade_em: new Date().toISOString(), novidade_suporte: true, novidade_cliente: false, atualizado_em: new Date().toISOString() }).eq('id', id);
  await avisarSuporte(`${reaberto ? 'Chamado reaberto' : 'Nova mensagem'} ${c.protocolo}: ${c.assunto}`, [
    ['Protocolo', c.protocolo as string], ['Empresa', (c.empresa_nome as string) ?? '—'], ['Quem', s.nome ?? '—'], ['Mensagem', msg || '(só imagem)'],
  ], imgs.length);
  return ok({ chamado: await detalheChamado(db, id), reaberto });
}
