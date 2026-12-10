import { supabaseAdmin } from '@/lib/supabase-admin';
import { dentroDoLimite } from '@/lib/limites';
import { alertar } from '@/lib/monitor';
import { contatoSuporte } from '@/lib/suporte';
import { enviarEmail, esc } from '@/lib/email';
import { urlApp } from '@/lib/empresa';
import { corpoJson, erro, ipDe, ok, texto } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** O formulário fica no SITE (outro domínio): libera só as origens configuradas em SITE_URL / SITE_ORIGENS */
function origensPermitidas() {
  return [process.env.SITE_URL, ...(process.env.SITE_ORIGENS ?? '').split(','), process.env.NEXT_PUBLIC_APP_URL]
    .map((x) => (x ?? '').trim().replace(/\/$/, ''))
    .filter(Boolean);
}
function cors(req: Request) {
  const o = req.headers.get('origin') ?? '';
  const h: Record<string, string> = { Vary: 'Origin' };
  if (o && origensPermitidas().includes(o)) {
    h['Access-Control-Allow-Origin'] = o;
    h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}
function comCors(req: Request, r: Response) {
  for (const [k, v] of Object.entries(cors(req))) r.headers.set(k, v);
  return r;
}

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req) });
}

const FAIXAS = ['Até 100', '101 a 300', '301 a 1.000', '1.001 a 3.000', 'Mais de 3.000'];

/** Formulário da página de apresentação: grava o contato, avisa a equipe e responde a quem pediu */
export async function POST(req: Request) {
  return comCors(req, await receber(req));
}

async function receber(req: Request) {
  const db = supabaseAdmin();
  const b = await corpoJson(req);
  if (typeof b.site === 'string' && b.site.trim()) return ok({ mensagem: 'Recebemos! Entraremos em contato.' }); // robô (campo invisível)
  if (!(await dentroDoLimite(db, `contato:${ipDe(req)}`, 5, 3600))) return erro('Muitos envios em pouco tempo. Tente mais tarde ou fale pelo WhatsApp.', 429);
  const nome = texto(b.nome, 120);
  const empresa = texto(b.empresa, 120);
  const email = texto(b.email, 160).toLowerCase();
  if (nome.length < 2 || empresa.length < 2) return erro('Informe seu nome e o nome da empresa.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return erro('Informe um e-mail válido.');
  const colaboradores = FAIXAS.includes(String(b.colaboradores)) ? String(b.colaboradores) : null;
  const origem: Record<string, string> = {};
  if (b.origem && typeof b.origem === 'object') for (const [k, v] of Object.entries(b.origem as Record<string, unknown>).slice(0, 10)) if (typeof v === 'string') origem[k.slice(0, 30)] = v.slice(0, 200);
  const dados = { nome, empresa, email, cargo: texto(b.cargo, 80) || null, telefone: texto(b.telefone, 40) || null, colaboradores, mensagem: texto(b.mensagem, 2000) || null, origem, ip: ipDe(req) };
  const { error } = await db.from('leads').insert(dados);
  if (error) return erro('Não foi possível enviar agora. Fale com a gente pelo WhatsApp ou e-mail.', 500);

  const base = urlApp();
  const site = (process.env.SITE_URL || base || '').replace(/\/$/, '');
  const sup = contatoSuporte();
  await Promise.all([
    alertar(`Novo contato comercial: ${empresa}`, [
      ['Nome', nome], ['Empresa', empresa], ['Cargo', dados.cargo ?? '—'], ['E-mail', email], ['WhatsApp', dados.telefone ?? '—'],
      ['Colaboradores', colaboradores ?? '—'], ['Mensagem', dados.mensagem ?? '—'], ['Origem', Object.entries(origem).map(([k, v]) => `${k}=${v}`).join(' · ') || 'direto'],
    ], base ? `${base}/plataforma#contatos` : undefined),
    enviarEmail({
      to: [email],
      assunto: 'Recebemos seu contato · Justificativas Digitais',
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#16191D;max-width:560px">
        <p>Olá, ${esc(nome.split(' ')[0])}!</p>
        <p>Obrigado pelo interesse no <strong>Justificativas Digitais</strong>. Recebemos seu contato e vamos responder em até 1 dia útil para combinar uma demonstração e o piloto gratuito da ${esc(empresa)}.</p>
        ${site ? `<p>Enquanto isso, a apresentação completa mostra cada tela do sistema:<br><a href="${site}/justificativas-digitais-apresentacao.pdf">Baixar a apresentação (PDF)</a></p>` : ''}
        ${sup.whatsappLink ? `<p>Prefere falar agora? <a href="${sup.whatsappLink}">Chame no WhatsApp</a>.</p>` : ''}
        <p style="color:#8A8F96;font-size:12px">Você recebeu este e-mail porque preencheu o formulário em ${esc(site || 'nosso site')}.</p></div>`,
      texto: `Olá, ${nome.split(' ')[0]}! Recebemos seu contato e vamos responder em até 1 dia útil.${site ? ` Apresentação: ${site}/justificativas-digitais-apresentacao.pdf` : ''}`,
    }).catch((e) => console.error('contato confirmação', e)),
  ]);
  return ok({ mensagem: 'Recebemos seu contato e vamos responder em até 1 dia útil. Enviamos uma confirmação para o seu e-mail.' });
}
