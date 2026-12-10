import { supabaseAdmin } from '@/lib/supabase-admin';
import { dentroDoLimite } from '@/lib/limites';
import { avisarCliente, avisarSuporte, contatoSuporte, lerImagens, linkDoChamado, listaEmails, novoProtocolo, registrarMensagem, solicitante } from '@/lib/suporte';
import { ASSUNTOS_SUPORTE } from '@/lib/suporte-comum';
import { agenteDe, corpoJson, erro, ipDe, ok, texto } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** Meus chamados (gestão ou colaborador). RH/administração vê os da empresa toda. */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const s = await solicitante(db, req);
  if (s.origem === 'publico') return erro('Entre no sistema para ver seus chamados.', 401);
  let q = db
    .from('chamados')
    .select('id, protocolo, assunto, status, criado_em, ultima_atividade_em, novidade_cliente, nome, autor_gestor_id, autor_colaborador_id')
    .order('ultima_atividade_em', { ascending: false })
    .limit(100);
  if (s.veEmpresa) q = q.eq('empresa_id', s.empresaId!);
  else if (s.gestorId) q = q.eq('autor_gestor_id', s.gestorId);
  else if (s.colabId) q = q.eq('autor_colaborador_id', s.colabId);
  else return ok({ chamados: [], contato: contatoSuporte() });
  const { data } = await q;
  const meus = (data ?? []).map((c) => ({ ...c, meu: (s.gestorId && c.autor_gestor_id === s.gestorId) || (s.colabId && c.autor_colaborador_id === s.colabId) }));
  return ok({
    chamados: meus.map(({ autor_gestor_id: _g, autor_colaborador_id: _c, ...x }) => ({ ...x, novidade_cliente: x.meu ? x.novidade_cliente : false })),
    veEmpresa: s.veEmpresa,
    contato: contatoSuporte(),
  });
}

/** Abre um chamado (com até 3 prints/fotos) */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  if (!(await dentroDoLimite(db, `suporte:${ipDe(req)}`, 8, 3600))) return erro('Muitos chamados em pouco tempo. Tente de novo mais tarde ou use o contato da página de ajuda.', 429);
  const b = await corpoJson(req);
  const assunto = ASSUNTOS_SUPORTE.includes(String(b.assunto)) ? String(b.assunto) : 'Outro';
  const mensagem = texto(b.mensagem, 4000);
  if (mensagem.length < 10) return erro('Descreva o problema em pelo menos uma frase.');
  const imgs = lerImagens(b.imagens);
  if ('erro' in imgs) return erro(imgs.erro);

  const s = await solicitante(db, req, b);
  const nome = s.nome ?? (texto(b.nome, 120) || null);
  const contato = s.contato ?? (texto(b.contato, 200) || null);
  if (s.origem === 'publico' && !contato) return erro('Informe um e-mail ou telefone para a resposta.');

  const protocolo = novoProtocolo();
  const pagina = texto(b.pagina, 300) || null;
  const { data: c, error } = await db
    .from('chamados')
    .insert({
      protocolo, empresa_id: s.empresaId, empresa_nome: s.empresaNome, origem: s.origem, nome, contato, assunto, mensagem, pagina,
      navegador: agenteDe(req)?.slice(0, 300) ?? null, autor_gestor_id: s.gestorId, autor_colaborador_id: s.colabId,
    })
    .select('id, empresa_id, autor_gestor_id, autor_colaborador_id')
    .single();
  if (error || !c) return erro('Não foi possível registrar agora. Use o e-mail ou WhatsApp da página de ajuda.', 500);
  try {
    await registrarMensagem(db, c, { tipo: 'cliente', nome }, mensagem, imgs);
  } catch (e) {
    return erro(e instanceof Error ? e.message : 'Falha ao guardar as imagens.', 500);
  }

  const sup = contatoSuporte();
  const link = linkDoChamado(c, s.empresaSlug);
  const para = listaEmails(contato);
  await Promise.all([
    avisarSuporte(`Novo chamado ${protocolo}: ${assunto}`, [
      ['Protocolo', protocolo], ['Assunto', assunto], ['Empresa', s.empresaNome ?? '—'], ['Quem', `${nome ?? '—'} · ${s.origem}`],
      ['Contato', contato ?? '—'], ['Tela', pagina ?? '—'], ['Mensagem', mensagem],
    ], imgs.length),
    avisarCliente(
      para,
      `Recebemos seu chamado ${protocolo}`,
      [`Olá${nome ? `, ${nome.split(' ')[0]}` : ''}.`, `Recebemos seu chamado <strong>${protocolo}</strong> (${assunto}).`, `Prazo: ${sup.prazo}.<br>Atendimento: ${sup.horario}.`],
      mensagem,
      link
    ),
  ]);
  return ok({
    id: c.id,
    protocolo,
    prazo: sup.prazo,
    mensagem: `Chamado ${protocolo} registrado. ${para.length ? 'Enviamos a confirmação para o seu e-mail. ' : ''}${link ? 'Acompanhe e responda na aba Suporte. ' : ''}Prazo: ${sup.prazo}.`,
  });
}
