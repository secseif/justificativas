import 'server-only';
import { randomBytes, randomUUID } from 'crypto';
import type { Db } from './supabase-admin';
import { gestorDaRequisicao } from './gestor';
import { colabDaRequisicao } from './sessao-colab';
import { empresaPorSlug, urlApp } from './empresa';
import { enviarEmail, esc, listaEmails } from './email';
import { alertar } from './monitor';
import { CARGOS_ADMIN } from './tipos';
import { MAX_IMAGENS_SUPORTE, SITUACAO_CHAMADO, type ChamadoDetalhe, type MensagemChamado } from './suporte-comum';

export const BUCKET_SUPORTE = 'suporte';
const MAX_BYTES = 3 * 1024 * 1024;

/** Contatos do suporte (configurados na Vercel) */
export function contatoSuporte() {
  const email = process.env.SUPORTE_EMAIL || (process.env.SUPERADMIN_EMAILS ?? '').split(',')[0]?.trim() || '';
  const whats = (process.env.SUPORTE_WHATSAPP ?? '').replace(/\D/g, '');
  return {
    email,
    whatsapp: whats,
    whatsappLink: whats ? `https://wa.me/${whats}` : '',
    horario: process.env.SUPORTE_HORARIO || 'Segunda a sexta, 8h às 18h (horário de Brasília)',
    prazo: process.env.SUPORTE_PRAZO || 'primeira resposta em até 1 dia útil; problemas que impedem o uso: em até 4 horas úteis',
  };
}

export type Solicitante = {
  origem: 'gestao' | 'colaborador' | 'publico';
  nome: string | null;
  contato: string | null;
  empresaId: string | null;
  empresaNome: string | null;
  empresaSlug: string | null;
  gestorId: string | null;
  colabId: string | null;
  /** RH/administração vê todos os chamados da empresa */
  veEmpresa: boolean;
};

/** Quem está pedindo: gestão (login), colaborador (sessão) ou visitante */
export async function solicitante(db: Db, req: Request, b: Record<string, unknown> = {}): Promise<Solicitante> {
  const base: Solicitante = { origem: 'publico', nome: null, contato: null, empresaId: null, empresaNome: null, empresaSlug: null, gestorId: null, colabId: null, veEmpresa: false };
  const auth = req.headers.get('authorization') ?? '';
  if (/^Bearer\s+\S{20,}/.test(auth)) {
    const g = await gestorDaRequisicao(db, req, { ignorarMfa: true });
    if ('ctx' in g)
      return {
        ...base,
        origem: 'gestao',
        nome: `${g.ctx.nome} (${g.ctx.cargo})`,
        contato: g.ctx.email,
        empresaId: g.ctx.empresa.id,
        empresaNome: g.ctx.empresa.nome,
        empresaSlug: g.ctx.empresa.slug,
        gestorId: g.ctx.id,
        veEmpresa: CARGOS_ADMIN.includes(g.ctx.cargo),
      };
  }
  const c = await colabDaRequisicao(db, req);
  if (c)
    return {
      ...base,
      origem: 'colaborador',
      nome: `${c.colab.nome} (crachá ${c.colab.cracha})`,
      contato: (typeof b.contato === 'string' && b.contato.trim()) || c.colab.email || c.colab.telefone,
      empresaId: c.empresa.id,
      empresaNome: c.empresa.nome,
      empresaSlug: c.empresa.slug,
      colabId: c.quiosque ? null : c.colab.id, // no quiosque (aparelho compartilhado) não guarda histórico
    };
  if (typeof b.slug === 'string' && b.slug) {
    const e = await empresaPorSlug(db, b.slug);
    if (e) return { ...base, empresaId: e.id, empresaNome: e.nome, empresaSlug: e.slug };
  }
  return base;
}

type Imagem = { buf: Buffer; mime: string; ext: string; nome: string };

/** Prints/fotos em data URL (o navegador já reduz). Confere o tipo real pelos primeiros bytes. */
export function lerImagens(v: unknown): Imagem[] | { erro: string } {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) return { erro: 'Anexos inválidos.' };
  if (v.length > MAX_IMAGENS_SUPORTE) return { erro: `No máximo ${MAX_IMAGENS_SUPORTE} imagens por mensagem.` };
  const out: Imagem[] = [];
  for (const item of v) {
    const o = (typeof item === 'string' ? { dados: item } : item) as { dados?: string; nome?: string };
    const m = String(o?.dados ?? '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return { erro: 'Envie imagens JPG, PNG ou WEBP.' };
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_BYTES) return { erro: 'Imagem muito grande (máximo 3 MB).' };
    const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const webp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    const tipo = jpg ? ['image/jpeg', 'jpg'] : png ? ['image/png', 'png'] : webp ? ['image/webp', 'webp'] : null;
    if (!tipo) return { erro: 'Envie imagens JPG, PNG ou WEBP.' };
    out.push({ buf, mime: tipo[0], ext: tipo[1], nome: String(o.nome ?? `imagem.${tipo[1]}`).replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 80) || `imagem.${tipo[1]}` });
  }
  return out;
}

async function salvarImagens(db: Db, chamado: { id: string; empresa_id: string | null }, mensagemId: string, imgs: Imagem[]) {
  for (const f of imgs) {
    const caminho = `${chamado.empresa_id ?? 'publico'}/${chamado.id}/${randomUUID()}.${f.ext}`;
    const { error } = await db.storage.from(BUCKET_SUPORTE).upload(caminho, f.buf, { contentType: f.mime });
    if (error) {
      console.error('suporte anexo', error);
      throw new Error('Não foi possível guardar a imagem.');
    }
    await db.from('chamado_anexos').insert({ chamado_id: chamado.id, mensagem_id: mensagemId, caminho, nome: f.nome, tipo: f.mime, tamanho: f.buf.length });
  }
}

/** Grava uma mensagem (e as imagens) no chamado */
export async function registrarMensagem(
  db: Db,
  chamado: { id: string; empresa_id: string | null },
  autor: { tipo: 'cliente' | 'suporte'; nome: string | null },
  texto: string,
  imgs: Imagem[]
) {
  const { data: m, error } = await db.from('chamado_mensagens').insert({ chamado_id: chamado.id, autor_tipo: autor.tipo, autor_nome: autor.nome, texto }).select('id').single();
  if (error || !m) throw new Error('Não foi possível registrar a mensagem.');
  await salvarImagens(db, chamado, m.id as string, imgs);
  return m.id as string;
}

export function novoProtocolo() {
  return `SUP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(2).toString('hex').toUpperCase()}`;
}

/** Chamado com a conversa e links temporários das imagens (10 min) */
export async function detalheChamado(db: Db, id: string, completo = false): Promise<ChamadoDetalhe | null> {
  const campos = completo
    ? 'id, protocolo, assunto, status, criado_em, ultima_atividade_em, novidade_cliente, novidade_suporte, nome, empresa_nome, origem, contato, pagina, navegador, empresa_id'
    : 'id, protocolo, assunto, status, criado_em, ultima_atividade_em, novidade_cliente, nome, empresa_id';
  const { data: c } = await db.from('chamados').select(campos).eq('id', id).maybeSingle();
  if (!c) return null;
  const [{ data: ms }, { data: as }] = await Promise.all([
    db.from('chamado_mensagens').select('id, autor_tipo, autor_nome, texto, criado_em').eq('chamado_id', id).order('criado_em'),
    db.from('chamado_anexos').select('id, mensagem_id, caminho, nome, tipo, tamanho').eq('chamado_id', id).order('criado_em'),
  ]);
  const caminhos = (as ?? []).map((a) => a.caminho as string);
  const urls = new Map<string, string>();
  if (caminhos.length) {
    const { data } = await db.storage.from(BUCKET_SUPORTE).createSignedUrls(caminhos, 600);
    for (const x of data ?? []) if (x.path && x.signedUrl) urls.set(x.path, x.signedUrl);
  }
  const mensagens: MensagemChamado[] = (ms ?? []).map((m) => ({
    ...(m as Omit<MensagemChamado, 'anexos'>),
    anexos: (as ?? []).filter((a) => a.mensagem_id === m.id).map((a) => ({ id: a.id as string, nome: a.nome as string | null, url: urls.get(a.caminho as string) ?? null, tipo: a.tipo as string, tamanho: a.tamanho as number })),
  }));
  const { empresa_id: _e, ...resto } = c as unknown as ChamadoDetalhe & { empresa_id: string | null };
  return { ...resto, mensagens };
}

/** O solicitante pode ver este chamado? (quem abriu, ou RH/administração da mesma empresa) */
export async function podeVerChamado(db: Db, s: Solicitante, id: string) {
  if (s.origem === 'publico') return null;
  const { data: c } = await db.from('chamados').select('id, empresa_id, autor_gestor_id, autor_colaborador_id, status, protocolo, assunto, empresa_nome, nome, contato').eq('id', id).maybeSingle();
  if (!c) return null;
  if (s.gestorId && c.autor_gestor_id === s.gestorId) return c;
  if (s.colabId && c.autor_colaborador_id === s.colabId) return c;
  if (s.veEmpresa && s.empresaId && c.empresa_id === s.empresaId) return c;
  return null;
}

/** Avisa a equipe de suporte (e-mail/Teams) */
export async function avisarSuporte(titulo: string, linhas: [string, string][], qtdImagens: number) {
  const base = urlApp();
  await alertar(titulo, qtdImagens ? [...linhas, ['Imagens', `${qtdImagens} anexada(s) — veja no painel`]] : linhas, base ? `${base}/plataforma#chamados` : undefined);
  const sup = contatoSuporte();
  const alerta = (process.env.ALERTA_EMAILS || process.env.SUPERADMIN_EMAILS || '').split(',').map((x) => x.trim().toLowerCase());
  if (sup.email && !alerta.includes(sup.email.toLowerCase()))
    await enviarEmail({
      to: [sup.email],
      assunto: `[Suporte] ${titulo}`.slice(0, 180),
      html: `<div style="font-family:Arial,sans-serif;font-size:14px"><table>${linhas.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5B6169;vertical-align:top">${esc(k)}</td><td style="white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}</table>${base ? `<p><a href="${base}/plataforma#chamados">Abrir no painel</a></p>` : ''}</div>`,
      texto: linhas.map(([k, v]) => `${k}: ${v}`).join('\n'),
    }).catch((e) => console.error('suporte email', e));
}

/** Link para a pessoa acompanhar o chamado no sistema */
export function linkDoChamado(c: { autor_gestor_id?: string | null; autor_colaborador_id?: string | null }, slug: string | null) {
  const base = urlApp();
  if (!base) return '';
  if (c.autor_gestor_id) return `${base}/painel?aba=suporte`;
  if (c.autor_colaborador_id && slug) return `${base}/e/${slug}?aba=suporte`;
  return '';
}

/** E-mail para quem abriu o chamado */
export async function avisarCliente(para: string[], assunto: string, paragrafos: string[], citacao?: string, link?: string) {
  if (!para.length) return;
  await enviarEmail({
    to: para,
    assunto,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#16191D">${paragrafos.map((p) => `<p>${p}</p>`).join('')}${citacao ? `<p style="white-space:pre-wrap;border-left:3px solid #0F5F55;padding-left:10px;color:#34393F">${esc(citacao)}</p>` : ''}${link ? `<p><a href="${esc(link)}">Ver o chamado e responder</a></p>` : ''}<p style="color:#8A8F96;font-size:12px">Suporte · Justificativas Digitais</p></div>`,
    texto: `${paragrafos.map((p) => p.replace(/<[^>]+>/g, '')).join('\n')}${citacao ? `\n\n${citacao}` : ''}${link ? `\n\n${link}` : ''}`,
  }).catch((e) => console.error('suporte cliente', e));
}

export const rotuloSituacao = (s: string) => (SITUACAO_CHAMADO[s] ?? s).toLowerCase();
export { listaEmails };

/** Resposta do suporte (plataforma): mensagem opcional, imagens, nova situação e e-mail para quem abriu */
export async function responderComoSuporte(
  db: Db,
  id: string,
  o: { texto?: string | null; imagens?: Imagem[]; status?: string | null; notificar?: boolean; autor?: string }
): Promise<{ erro: string; codigo: number } | { ok: true; status: string }> {
  const { data: c } = await db.from('chamados').select('id, empresa_id, protocolo, assunto, status, nome, contato, autor_gestor_id, autor_colaborador_id, empresas(slug)').eq('id', id).maybeSingle();
  if (!c) return { erro: 'Chamado não encontrado.', codigo: 404 };
  const status = o.status && ['aberto', 'em_andamento', 'resolvido'].includes(o.status) ? o.status : (c.status as string);
  const txt = (o.texto ?? '').trim();
  const imgs = o.imagens ?? [];
  if (txt || imgs.length) await registrarMensagem(db, c, { tipo: 'suporte', nome: o.autor ?? 'Suporte' }, txt || '(imagem)', imgs);
  const agora = new Date().toISOString();
  const mudou: Record<string, unknown> = { status, atualizado_em: agora, novidade_suporte: false };
  if (txt || imgs.length) Object.assign(mudou, { resposta: txt || null, ultima_atividade_em: agora, novidade_cliente: true });
  await db.from('chamados').update(mudou).eq('id', id);
  const para = listaEmails(c.contato as string);
  if ((txt || imgs.length || status !== c.status) && para.length && o.notificar !== false) {
    const slug = (c.empresas as unknown as { slug: string } | null)?.slug ?? null;
    await avisarCliente(
      para,
      `Chamado ${c.protocolo}: ${txt || imgs.length ? 'nova resposta do suporte' : rotuloSituacao(status)}`,
      [`Olá${c.nome ? `, ${esc(String(c.nome).split(' ')[0])}` : ''}.`, `Seu chamado <strong>${c.protocolo}</strong> (${esc(c.assunto as string)}) está <strong>${rotuloSituacao(status)}</strong>.${imgs.length ? ` O suporte anexou ${imgs.length} imagem(ns).` : ''}`],
      txt || undefined,
      linkDoChamado(c, slug)
    );
  }
  return { ok: true, status };
}
