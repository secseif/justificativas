import 'server-only';
import { linhasJustificativa, fmtData, fmtMinutos, CARGOS, type DadosLinhas } from './tipos';
import { saudacao, dataHoraNoFuso } from './tempo';
import type { Empresa } from './empresa';
import nodemailer from 'nodemailer';
import { supabaseAdmin } from './supabase-admin';
import { decifrar } from './cripto';

export function esc(s: unknown) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function listaEmails(v?: string | null) {
  return [...new Set((v ?? '').split(/[,;]/).map((s) => s.trim().toLowerCase()).filter((s) => /.+@.+\..+/.test(s)))];
}

function remetente(empresa?: Empresa, endereco?: string | null, nome?: string | null) {
  const base = process.env.EMAIL_REMETENTE || 'Justificativas <onboarding@resend.dev>';
  const m = base.match(/<([^>]+)>/);
  const end = endereco || (m ? m[1] : base);
  const nomeFinal = (nome || (empresa ? `${empresa.nome} · Justificativas` : '')).replace(/[<>"\r\n]/g, '');
  return nomeFinal ? `${nomeFinal} <${end}>` : endereco ? end : base;
}

// ---------------- Forma de envio da empresa (Resend ou SMTP da própria caixa) ----------------
export type ConfigEmail = {
  modo: 'resend' | 'smtp' | 'graph';
  graph_tenant?: string | null;
  graph_client_id?: string | null;
  graph_segredo_cifrado?: string | null;
  graph_remetente?: string | null;
  remetente: string | null;
  nome_remetente: string | null;
  smtp_host: string | null;
  smtp_porta: number | null;
  smtp_seguro: boolean;
  smtp_usuario: string | null;
  smtp_senha_cifrada: string | null;
};
const cacheConfig = new Map<string, { em: number; c: ConfigEmail | null }>();
export function limparCacheEmail(empresaId: string) {
  cacheConfig.delete(empresaId);
}
async function configEmail(empresaId: string): Promise<ConfigEmail | null> {
  const c = cacheConfig.get(empresaId);
  if (c && Date.now() - c.em < 60000) return c.c;
  let cfg: ConfigEmail | null = null;
  try {
    const { data } = await supabaseAdmin()
      .from('empresas_email')
      .select('*')
      .eq('empresa_id', empresaId)
      .maybeSingle();
    cfg = (data as ConfigEmail | null) ?? null;
  } catch {
    cfg = null; // banco sem o script 29: segue pelo Resend
  }
  cacheConfig.set(empresaId, { em: Date.now(), c: cfg });
  return cfg;
}

// Microsoft 365 aceita ~30 mensagens por minuto por caixa: espaça os envios deste servidor
let ultimoSmtp = 0;
async function respeitarLimiteSmtp() {
  const espera = ultimoSmtp + 2200 - Date.now();
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
  ultimoSmtp = Date.now();
}

// ---------------- Microsoft Graph (Microsoft 365 sem senha da caixa) ----------------
const tokensGraph = new Map<string, { token: string; expira: number }>();

async function tokenGraph(tenant: string, clientId: string, segredo: string) {
  const chave = `${tenant}|${clientId}`;
  const t = tokensGraph.get(chave);
  if (t && t.expira > Date.now() + 60000) return t.token;
  const base = process.env.GRAPH_LOGIN_URL || 'https://login.microsoftonline.com';
  let res: Response;
  try {
    res = await fetch(`${base}/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: segredo, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
    });
  } catch (e) {
    throw new Error(`GRAPH: conexão ${(e as Error).message}`);
  }
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(`GRAPH: token ${res.status} ${j.error ?? ''} ${j.error_description ?? ''}`.trim());
  tokensGraph.set(chave, { token: j.access_token, expira: Date.now() + (j.expires_in ?? 3000) * 1000 });
  return j.access_token;
}

/** Envia pela caixa do Microsoft 365 via Graph (aparece em "Itens enviados"). Lança "GRAPH: ..." em caso de erro. */
export async function enviarPorGraph(
  cfg: { tenant: string; clientId: string; segredo: string; remetente: string },
  m: { to: string[]; cc?: string[]; assunto: string; html: string; texto: string; anexos?: Anexo[] }
) {
  if (!cfg.tenant || !cfg.clientId || !cfg.segredo || !cfg.remetente) throw new Error('GRAPH: configuração incompleta.');
  const token = await tokenGraph(cfg.tenant, cfg.clientId, cfg.segredo);
  const base = process.env.GRAPH_API_URL || 'https://graph.microsoft.com';
  const dest = (xs: string[]) => xs.map((address) => ({ emailAddress: { address } }));
  let res: Response;
  try {
    res = await fetch(`${base}/v1.0/users/${encodeURIComponent(cfg.remetente)}/sendMail`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: m.assunto,
          body: { contentType: 'HTML', content: m.html },
          toRecipients: dest(m.to),
          ccRecipients: m.cc?.length ? dest(m.cc) : undefined,
          attachments: m.anexos?.map((a) => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: a.filename, contentBytes: a.content })),
        },
        saveToSentItems: true,
      }),
    });
  } catch (e) {
    throw new Error(`GRAPH: conexão ${(e as Error).message}`);
  }
  if (res.status === 401) tokensGraph.delete(`${cfg.tenant}|${cfg.clientId}`);
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
    throw new Error(`GRAPH: envio ${res.status} ${j.error?.code ?? ''} ${j.error?.message ?? ''}`.trim());
  }
  return { id: null };
}

/** Erros do Azure/Graph em português, dizendo o que a TI precisa ajustar */
export function explicarErroGraph(msg: string): string {
  const d = msg.replace(/^GRAPH: /, '');
  if (/AADSTS7000222/.test(d)) return 'O segredo do aplicativo no Azure expirou. Peça à TI um novo "segredo do cliente" e atualize em Configurações › Envio de e-mails.';
  if (/AADSTS7000215|invalid_client/i.test(d)) return 'O segredo do aplicativo está errado. Confira com a TI (copie o "Valor" do segredo, não o "ID do segredo").';
  if (/AADSTS700016/.test(d)) return 'O ID do aplicativo (cliente) não foi encontrado nesse diretório. Confira os dois IDs com a TI.';
  if (/AADSTS90002|AADSTS900023|AADSTS90013|tenant.*not found/i.test(d)) return 'O ID do diretório (locatário) está errado. Confira com a TI (Azure › Visão geral do aplicativo).';
  if (/ErrorAccessDenied|Authorization_RequestDenied|envio 403/i.test(d))
    return 'O Microsoft 365 negou o envio: falta a permissão "Mail.Send" (de aplicativo) com consentimento do administrador, ou a política de acesso não inclui essa caixa. Peça à TI para conferir.';
  if (/ErrorInvalidUser|MailboxNotEnabledForRESTAPI|ResourceNotFound|envio 404/i.test(d)) return 'A caixa que envia não foi encontrada no Microsoft 365. Confira o e-mail informado.';
  if (/ErrorQuotaExceeded|ApplicationThrottled|429/i.test(d)) return 'Limite de envios do Microsoft 365 atingido. Os próximos saem em seguida.';
  if (/ErrorInvalidRecipients|InvalidRecipients/i.test(d)) return 'Um dos destinatários é inválido. Confira os e-mails cadastrados.';
  if (/conexão/i.test(d)) return 'Não foi possível falar com o Microsoft 365 agora. Tente de novo em alguns minutos.';
  if (/configuração incompleta/i.test(d)) return 'O envio pelo Microsoft 365 (Graph) está incompleto: preencha os IDs, o segredo e a caixa em Configurações › Envio de e-mails.';
  return `O Microsoft 365 recusou o envio (${d.slice(0, 160)}).`;
}

/** Envia por SMTP (ex.: smtp.office365.com:587 com STARTTLS). Lança "SMTP: ..." em caso de erro. */
export async function enviarPorSmtp(
  cfg: Pick<ConfigEmail, 'smtp_host' | 'smtp_porta' | 'smtp_seguro' | 'smtp_usuario' | 'nome_remetente'> & { senha: string },
  empresa: Empresa | undefined,
  m: { to: string[]; cc?: string[]; assunto: string; html: string; texto: string; anexos?: Anexo[] }
) {
  if (!cfg.smtp_host || !cfg.smtp_usuario || !cfg.senha) throw new Error('SMTP: configuração incompleta (servidor, usuário ou senha).');
  const t = nodemailer.createTransport({
    host: cfg.smtp_host,
    port: cfg.smtp_porta || 587,
    secure: !!cfg.smtp_seguro,
    requireTLS: !cfg.smtp_seguro && !/^(localhost|127\.)/.test(cfg.smtp_host), // servidor local só em testes
    auth: { user: cfg.smtp_usuario, pass: cfg.senha },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
  });
  await respeitarLimiteSmtp();
  try {
    // O remetente precisa ser a própria caixa (o Microsoft 365 recusa "enviar como" outro endereço)
    const info = await t.sendMail({
      from: remetente(empresa, cfg.smtp_usuario, cfg.nome_remetente),
      to: m.to,
      cc: m.cc?.length ? m.cc : undefined,
      subject: m.assunto,
      html: m.html,
      text: m.texto,
      attachments: m.anexos?.map((a) => ({ filename: a.filename, content: Buffer.from(a.content, 'base64') })),
    });
    return { id: info.messageId };
  } catch (e) {
    const x = e as { message?: string; responseCode?: number; response?: string; code?: string };
    throw new Error(`SMTP: ${x.responseCode ? `${x.responseCode} ` : ''}${x.response || x.message || x.code || 'erro desconhecido'}`);
  } finally {
    t.close();
  }
}

export type Anexo = { filename: string; content: string }; // content em base64

/** Traduz o erro de envio (Resend) em uma frase que o gestor entende e que ajuda o suporte */
export function explicarErroEmail(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? '');
  if (/^SMTP: /.test(msg)) return explicarErroSmtp(msg);
  if (/^GRAPH: /.test(msg)) return explicarErroGraph(msg);
  if (/CHAVE_CRIPTO/.test(msg)) return 'A senha do e-mail da empresa não pode ser lida (falta a CHAVE_CRIPTO na Vercel). Contate o suporte.';
  if (/RESEND_API_KEY/.test(msg)) return 'O envio de e-mail não está configurado (falta a chave da Resend na Vercel). Contate o suporte.';
  if (/destino configurado/i.test(msg)) return 'Não há e-mail do RH cadastrado para este setor nem para a empresa (Administração › Setores ou Configurações).';
  const m = msg.match(/^Resend (\d{3}): ([\s\S]*)$/);
  if (m) {
    const status = Number(m[1]);
    let det = m[2];
    try { det = JSON.parse(det).message ?? det; } catch {}
    if (/testing emails to your own email|verify a domain/i.test(det))
      return 'A Resend ainda está em modo de teste: só entrega para o e-mail do dono da conta. É preciso verificar o domínio da empresa na Resend e configurar EMAIL_REMETENTE. Contate o suporte.';
    if (/domain is not verified|not verified/i.test(det)) return 'O domínio do remetente não está verificado na Resend. Contate o suporte.';
    if (status === 401 || /api key/i.test(det)) return 'A chave da Resend é inválida ou foi revogada. Contate o suporte.';
    if (status === 422) return `A Resend recusou os dados do e-mail (${String(det).slice(0, 140)}). Confira o e-mail do RH cadastrado.`;
    if (status === 429) return 'Limite de envios da Resend atingido. Tente de novo em alguns minutos; se persistir, contate o suporte.';
    return `A Resend recusou o envio (erro ${status}: ${String(det).slice(0, 140)}). Contate o suporte.`;
  }
  if (/fetch failed|ENOTFOUND|ECONNRESET|timeout/i.test(msg)) return 'Não foi possível falar com o serviço de e-mail agora. Tente de novo em alguns minutos.';
  return 'O e-mail não pôde ser enviado. Contate o suporte.';
}

/** Erros comuns do Outlook/Microsoft 365 e de outros servidores, em português */
export function explicarErroSmtp(msg: string): string {
  const d = msg.replace(/^SMTP: /, '');
  if (/SmtpClientAuthentication is disabled|5\.7\.139.*disabled|basic authentication is disabled/i.test(d))
    return 'O Microsoft 365 da empresa está com o "SMTP autenticado" desligado para esta caixa. Peça à TI para ligar (Centro de administração › Usuários › a caixa › E-mail › Gerenciar aplicativos de e-mail › SMTP autenticado).';
  if (/5\.7\.139|5\.7\.3|535|Authentication unsuccessful|Invalid login|authentication failed/i.test(d))
    return 'Usuário ou senha do e-mail da empresa recusados. Se a conta tem verificação em duas etapas, use uma "senha de aplicativo". Se a senha mudou, atualize em Configurações › Envio de e-mails.';
  if (/SendAsDenied|5\.2\.252|not allowed to send as/i.test(d)) return 'A caixa não tem permissão para enviar com esse remetente. Use como remetente o próprio e-mail da caixa.';
  if (/4\.5\.127|rate|too many|throttl|4\.3\.2/i.test(d)) return 'O limite de envios da caixa foi atingido (cerca de 30 por minuto no Microsoft 365). Os próximos saem em seguida.';
  if (/5\.4\.1|Recipient address rejected|5\.1\.1|User unknown|mailbox unavailable/i.test(d)) return 'Um dos destinatários foi recusado pelo servidor. Confira os e-mails cadastrados.';
  if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|Greeting never received|Connection timeout/i.test(d))
    return 'Não foi possível conectar ao servidor de e-mail da empresa. Confira servidor e porta (Microsoft 365: smtp.office365.com, porta 587).';
  if (/configuração incompleta/i.test(d)) return 'O envio pela caixa da empresa está incompleto: preencha servidor, usuário e senha em Configurações › Envio de e-mails.';
  return `O servidor de e-mail da empresa recusou o envio (${d.slice(0, 160)}).`;
}

export async function enviarEmail(opts: {
  empresa?: Empresa;
  to: string[];
  cc?: string[];
  assunto: string;
  html: string;
  texto: string;
  anexos?: Anexo[];
}) {
  const to = [...new Set(opts.to)];
  if (to.length === 0) return null;
  const cc = (opts.cc ?? []).filter((c) => !to.includes(c));
  const cfg = opts.empresa ? await configEmail(opts.empresa.id) : null;
  if (cfg?.modo === 'graph') {
    const segredo = cfg.graph_segredo_cifrado ? decifrar(cfg.graph_segredo_cifrado) : '';
    return enviarPorGraph(
      { tenant: cfg.graph_tenant ?? '', clientId: cfg.graph_client_id ?? '', segredo, remetente: cfg.graph_remetente ?? '' },
      { to, cc, assunto: opts.assunto, html: opts.html, texto: opts.texto, anexos: opts.anexos }
    );
  }
  if (cfg?.modo === 'smtp') {
    const senha = cfg.smtp_senha_cifrada ? decifrar(cfg.smtp_senha_cifrada) : '';
    return enviarPorSmtp({ ...cfg, senha }, opts.empresa, { to, cc, assunto: opts.assunto, html: opts.html, texto: opts.texto, anexos: opts.anexos });
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY não configurada.');
  const res = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: remetente(opts.empresa, cfg?.remetente, cfg?.nome_remetente),
      to,
      cc: cc.length ? cc : undefined,
      subject: opts.assunto,
      html: opts.html,
      text: opts.texto,
      attachments: opts.anexos,
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return res.json();
}

/** Moldura visual com a marca da empresa */
export function moldura(empresa: Empresa, corpo: string) {
  const cor = esc(empresa.cor_primaria);
  const logo = empresa.logo_url
    ? `<img src="${esc(empresa.logo_url)}" alt="${esc(empresa.nome)}" style="max-height:40px;max-width:180px">`
    : `<strong style="font-size:16px">${esc(empresa.nome)}</strong>`;
  return `<!doctype html><html><body style="margin:0;background:#f3f1ec;padding:24px 12px">
<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#16191D">
  <div style="border-top:4px solid ${cor};padding:18px 24px;border-bottom:1px solid #ece8e0">${logo}</div>
  <div style="padding:24px;font-size:15px;line-height:1.55">${corpo}</div>
  <div style="padding:14px 24px;background:#faf9f6;color:#5A5F66;font-size:12px">Mensagem automática do sistema de justificativas. Contém dados pessoais protegidos pela LGPD — não encaminhe fora da empresa.</div>
</div></body></html>`;
}

function blocoLinhas(linhas: [string, string][]) {
  return `<p style="margin:0 0 16px">${linhas.map(([k, v]) => `<strong>${esc(k)}:</strong> ${esc(v)}`).join('<br>')}</p>`;
}

function botao(empresa: Empresa, texto: string, href: string) {
  return `<p><a href="${esc(href)}" style="display:inline-block;background:${esc(empresa.cor_primaria)};color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${esc(texto)}</a></p>`;
}

const txt = (linhas: [string, string][]) => linhas.map(([k, v]) => `${k}: ${v}`).join('\n');

// ------------------------------------------------------------------
// Modelos
// ------------------------------------------------------------------

/** Informações extras do aviso antecipado que vão no e-mail oficial */
export type ExtraOficial = {
  previstos?: [string, string][]; // ex.: [['Chegada prevista', '08:00']]
  confirmacao?: string | null; // "Horário confirmado por … pelo quiosque …"
  naoConfirmado?: boolean;
  enviadaEm?: string | null; // quando o colaborador registrou
};

function blocoExtra(x?: ExtraOficial) {
  if (!x) return { html: '', texto: '' };
  const l: string[] = [];
  const t: string[] = [];
  if (x.previstos?.length) {
    l.push(x.previstos.map(([k, v]) => `<strong>${esc(k)}:</strong> ${esc(v)}`).join('<br>'));
    t.push(x.previstos.map(([k, v]) => `${k}: ${v}`).join('\n'));
  }
  if (x.confirmacao) {
    l.push(esc(x.confirmacao));
    t.push(x.confirmacao);
  }
  if (x.naoConfirmado) {
    l.push('<strong>Horário informado previamente pelo colaborador, não confirmado no dia.</strong>');
    t.push('Horário informado previamente pelo colaborador, não confirmado no dia.');
  }
  if (!l.length) return { html: '', texto: '' };
  return {
    html: `<p style="margin:0 0 16px;padding:10px 12px;background:#f6f4ef;border-radius:8px;font-size:14px">${l.join('<br>')}</p>`,
    texto: `\n\n${t.join('\n')}`,
  };
}

/** O e-mail "oficial" quando a justificativa é aprovada */
export function modeloAprovado(
  empresa: Empresa,
  d: DadosLinhas,
  aprovadores: { nome: string; cargo: string; desc?: string | null }[],
  extra?: ExtraOficial
) {
  const linhas = linhasJustificativa(d);
  if (extra?.enviadaEm) linhas.push(['Registrada pelo colaborador em', extra.enviadaEm]);
  const oi = saudacao(empresa.fuso);
  const quando = dataHoraNoFuso(empresa.fuso);
  const quem = aprovadores.map((a) => a.desc || `${a.nome} (${CARGOS[a.cargo] ?? a.cargo})`).join(' e ');
  const x = blocoExtra(extra);
  return {
    assunto: `Justificativa de ponto · ${d.nome} · ${fmtData(d.data)}`,
    html: moldura(
      empresa,
      `<p>${oi}, segue abaixo a justificativa do colaborador:</p>${blocoLinhas(linhas)}${x.html}
       <p style="color:#3E434A;font-size:14px">Aprovado por <strong>${esc(quem)}</strong> em ${esc(quando)}.</p>`
    ),
    texto: `${oi}, segue abaixo a justificativa do colaborador:\n\n${txt(linhas)}${x.texto}\n\nAprovado por ${quem} em ${quando}.`,
  };
}

/** Várias justificativas do mesmo setor/turno/dia, empilhadas num único e-mail. */
export function modeloAprovadoLote(
  empresa: Empresa,
  cab: { setor: string | null; turno: string; data: string; total: number },
  itens: { d: DadosLinhas; aprovadores: { nome: string; cargo: string; desc?: string | null }[]; extra?: ExtraOficial }[]
) {
  const oi = saudacao(empresa.fuso);
  const alvo = [cab.setor, cab.turno ? `Turno ${cab.turno}` : null].filter(Boolean).join(' · ') || 'Justificativas';
  const linhasDe = (it: { d: DadosLinhas; extra?: ExtraOficial }) => {
    const linhas = linhasJustificativa(it.d);
    if (it.extra?.enviadaEm) linhas.push(['Registrada pelo colaborador em', it.extra.enviadaEm]);
    return linhas;
  };
  const quemDe = (it: { aprovadores: { nome: string; cargo: string; desc?: string | null }[] }) =>
    it.aprovadores.map((a) => a.desc || `${a.nome} (${CARGOS[a.cargo] ?? a.cargo})`).join(' e ');
  const blocosHtml = itens
    .map((it, i) => {
      const x = blocoExtra(it.extra);
      return `<div style="border:1px solid #ece8e0;border-left:3px solid ${esc(empresa.cor_primaria)};border-radius:8px;padding:12px 14px;margin:0 0 12px">
        <p style="margin:0 0 8px;font-weight:bold">${i + 1} · ${esc(it.d.nome)}</p>
        ${blocoLinhas(linhasDe(it))}${x.html}
        <p style="color:#5A5F66;font-size:13px;margin:6px 0 0">Aprovada por ${esc(quemDe(it))}.</p>
      </div>`;
    })
    .join('');
  const blocosTxt = itens.map((it, i) => `${i + 1}) ${txt(linhasDe(it))}${blocoExtra(it.extra).texto}\nAprovada por ${quemDe(it)}.`).join('\n\n');
  const titulo = `${alvo} · ${fmtData(cab.data)} · ${cab.total} justificativas`;
  return {
    assunto: `Justificativas de ponto · ${alvo} · ${fmtData(cab.data)} (${cab.total})`,
    html: moldura(empresa, `<p>${oi}, seguem as justificativas aprovadas:</p><p style="color:#5A5F66;font-size:13px;margin:0 0 14px">${esc(titulo)}</p>${blocosHtml}`),
    texto: `${oi}, seguem as justificativas aprovadas:\n${titulo}\n\n${blocosTxt}`,
  };
}

/** Link para criar ou redefinir a senha do painel de gestão (sai pela forma de envio da empresa) */
export function modeloAcessoGestao(empresa: Empresa, nome: string, link: string, tipo: 'convite' | 'recuperar') {
  const primeiro = (nome || '').split(' ')[0] || 'Olá';
  const oi = saudacao(empresa.fuso);
  const convite = tipo === 'convite';
  const titulo = convite ? `Seu acesso à gestão de justificativas · ${empresa.nome}` : `Redefinir sua senha · ${empresa.nome}`;
  const texto = convite
    ? `você foi cadastrado(a) no painel de gestão de justificativas de ponto da ${empresa.nome}. Toque no botão para criar sua senha.`
    : 'recebemos um pedido para redefinir a sua senha do painel de gestão. Toque no botão para criar uma nova.';
  const rodape = 'O link vale por pouco tempo e só pode ser usado uma vez. Se você não pediu, ignore este e-mail: sua senha continua a mesma.';
  return {
    assunto: titulo,
    html: moldura(empresa, `<p>${oi}, ${esc(primeiro)}: ${esc(texto)}</p>${botao(empresa, convite ? 'Criar minha senha' : 'Criar nova senha', link)}<p style="color:#5A5F66;font-size:13px">${esc(rodape)}</p>`),
    texto: `${oi}, ${primeiro}: ${texto}\n\n${link}\n\n${rodape}`,
  };
}

/** Código de confirmação para o colaborador redefinir o PIN esquecido */
export function modeloCodigoPin(empresa: Empresa, nome: string, codigo: string, minutos: number) {
  const primeiro = (nome || '').split(' ')[0] || 'Olá';
  const oi = saudacao(empresa.fuso);
  const rodape = `O código vale por ${minutos} minutos. Se você não pediu para redefinir seu PIN, ignore este e-mail: seu PIN continua o mesmo.`;
  return {
    assunto: `Código para redefinir seu PIN · ${empresa.nome}`,
    html: moldura(
      empresa,
      `<p>${oi}, ${esc(primeiro)}: use o código abaixo para criar um novo PIN de acesso.</p>
       <p style="font-size:30px;font-weight:bold;letter-spacing:6px;margin:8px 0 16px;color:${esc(empresa.cor_primaria)}">${esc(codigo)}</p>
       <p style="color:#5A5F66;font-size:13px">${esc(rodape)}</p>`
    ),
    texto: `${oi}, ${primeiro}: seu código para redefinir o PIN é ${codigo}.\n\n${rodape}`,
  };
}

/** Aviso antecipado aprovado: o RH fica sabendo antes, mas ainda não ocorreu */
export function modeloPrevisto(empresa: Empresa, d: DadosLinhas, quem: string) {
  const linhas = linhasJustificativa(d);
  const oi = saudacao(empresa.fuso);
  const aviso = 'Aviso antecipado — ainda NÃO ocorreu. A justificativa oficial será enviada depois da data, com o que de fato aconteceu.';
  return {
    assunto: `PREVISTO · Justificativa de ponto · ${d.nome} · ${fmtData(d.data)}`,
    html: moldura(
      empresa,
      `<p>${oi}.</p><p style="padding:10px 12px;background:#fff6db;border-radius:8px"><strong>${esc(aviso)}</strong></p>${blocoLinhas(linhas)}
       <p style="color:#3E434A;font-size:14px">Aviso validado por <strong>${esc(quem)}</strong>.</p>`
    ),
    texto: `${oi}.\n\n${aviso}\n\n${txt(linhas)}\n\nAviso validado por ${quem}.`,
  };
}

/** A justificativa (prevista ou oficial) deixou de valer */
export function modeloCancelamento(empresa: Empresa, d: DadosLinhas, motivo: string, enviadoEm: string | null, quem: string | null) {
  const linhas = linhasJustificativa(d);
  const oi = saudacao(empresa.fuso);
  const ref = enviadoEm ? ` enviada em ${enviadoEm}` : '';
  return {
    assunto: `CANCELADO · Justificativa de ponto · ${d.nome} · ${fmtData(d.data)}`,
    html: moldura(
      empresa,
      `<p>${oi}. <strong>Desconsiderar a justificativa${esc(ref)}</strong>:</p>
       <p style="padding:10px 12px;background:#fdecea;border-radius:8px"><strong>${esc(motivo)}</strong>${quem ? `<br>Registrado por ${esc(quem)}.` : ''}</p>${blocoLinhas(linhas)}`
    ),
    texto: `${oi}. Desconsiderar a justificativa${ref}:\n${motivo}${quem ? `\nRegistrado por ${quem}.` : ''}\n\n${txt(linhas)}`,
  };
}

/** Recusa formalizada ao DP: a ocorrência fica sem justificativa aceita */
export function modeloRecusa(empresa: Empresa, d: DadosLinhas, motivo: string, obsInterna: string | null, quem: string | null, quando: string | null) {
  const linhas = linhasJustificativa(d);
  const oi = saudacao(empresa.fuso);
  const cab = 'Justificativa RECUSADA pela liderança. A ocorrência abaixo fica sem justificativa aceita; trate conforme a política da empresa.';
  return {
    assunto: `RECUSADA · Justificativa de ponto · ${d.nome} · ${fmtData(d.data)}`,
    html: moldura(
      empresa,
      `<p>${oi}.</p><p style="padding:10px 12px;background:#fdecea;border-radius:8px"><strong>${esc(cab)}</strong></p>${blocoLinhas(linhas)}
       <p style="padding:10px 12px;background:#f6f4ef;border-radius:8px;font-size:14px"><strong>Motivo da recusa (enviado ao colaborador):</strong><br>${esc(motivo)}${obsInterna ? `<br><br><strong>Observação interna (o colaborador não recebe):</strong><br>${esc(obsInterna)}` : ''}</p>
       <p style="color:#3E434A;font-size:14px">Recusado por <strong>${esc(quem ?? 'liderança')}</strong>${quando ? ` em ${esc(quando)}` : ''}.</p>`
    ),
    texto: `${oi}.\n\n${cab}\n\n${txt(linhas)}\n\nMotivo da recusa (enviado ao colaborador): ${motivo}${obsInterna ? `\nObservação interna (o colaborador não recebe): ${obsInterna}` : ''}\n\nRecusado por ${quem ?? 'liderança'}${quando ? ` em ${quando}` : ''}.`,
  };
}

/** Horário corrigido depois que o oficial já tinha saído */
export function modeloRetificacao(empresa: Empresa, d: DadosLinhas, mudancas: [string, string][], quem: string | null) {
  const linhas = linhasJustificativa(d);
  const oi = saudacao(empresa.fuso);
  return {
    assunto: `RETIFICAÇÃO · Justificativa de ponto · ${d.nome} · ${fmtData(d.data)}`,
    html: moldura(
      empresa,
      `<p>${oi}. A justificativa abaixo teve o <strong>horário corrigido</strong>. Considere estes dados no lugar dos enviados antes:</p>
       <p style="padding:10px 12px;background:#e8f1ff;border-radius:8px">${mudancas.map(([k, v]) => `<strong>${esc(k)}:</strong> ${esc(v)}`).join('<br>')}${quem ? `<br>Registrado por ${esc(quem)}.` : ''}</p>${blocoLinhas(linhas)}`
    ),
    texto: `${oi}. A justificativa abaixo teve o horário corrigido:\n${mudancas.map(([k, v]) => `${k}: ${v}`).join('\n')}${quem ? `\nRegistrado por ${quem}.` : ''}\n\n${txt(linhas)}`,
  };
}

/** Pergunta para a gestão no dia de um aviso antecipado */
export function modeloPerguntaGestao(empresa: Empresa, d: DadosLinhas, pergunta: string, link: string, escalado: boolean, declarou?: string) {
  const linhas = linhasJustificativa(d);
  if (declarou) linhas.push(['O colaborador declarou', declarou]);
  const cab = escalado
    ? '<strong>Ninguém respondeu ainda</strong> e a confirmação subiu para você:'
    : 'Este aviso antecipado foi aprovado. Antes de o e-mail ir para o RH, confirme o que aconteceu:';
  return {
    assunto: `${escalado ? '[Sem resposta] ' : ''}${pergunta} · ${d.nome} · ${fmtData(d.data)}`,
    html: moldura(
      empresa,
      `<p style="font-size:17px"><strong>${esc(pergunta)}</strong></p><p>${cab}</p>${blocoLinhas(linhas)}
       <p>No painel, em <strong>Pendentes › Confirmar para enviar ao RH</strong>: aconteceu como avisado (envia ao RH), horário diferente, ou não aconteceu (cancela).</p>${botao(empresa, 'Responder no painel', link)}`
    ),
    texto: `${pergunta}\n\n${cab.replace(/<[^>]+>/g, '')}\n\n${txt(linhas)}\n\nResponder: ${link}`,
  };
}

/** Lembrete para o colaborador confirmar como foi o dia */
export function modeloLembreteConfirmacao(empresa: Empresa, d: DadosLinhas, link: string) {
  const primeiro = d.nome.split(' ')[0];
  return {
    assunto: `Confirme seu horário de ${fmtData(d.data)}`,
    html: moldura(
      empresa,
      `<p>Olá, ${esc(primeiro)}. Você avisou com antecedência sobre o dia <strong>${esc(fmtData(d.data))}</strong>.</p>
       <p>Confirme no app como foi: horário real, se veio normalmente ou, na falta, que não compareceu. Sua liderança também confirma antes de ir para o RH.</p>${botao(empresa, 'Abrir o app', link)}`
    ),
    texto: `Olá, ${primeiro}. Confirme no app como foi o dia ${fmtData(d.data)} (horário real ou se veio normalmente): ${link}`,
  };
}

export function modeloPendente(
  empresa: Empresa,
  d: DadosLinhas,
  link: string,
  extra: { nivel: number; niveis: number; anexo: boolean; modalidade: string; escalado?: boolean; ajuste?: string | null }
) {
  const linhas = linhasJustificativa(d);
  if (d.minutos) linhas.push(['Tempo fora da jornada', fmtMinutos(d.minutos)]);
  const cab = extra.ajuste
    ? `<strong>Ajuste de horário para revalidar</strong> (${esc(extra.ajuste)}):`
    : extra.escalado
    ? 'Esta justificativa está <strong>parada há mais tempo que o prazo</strong> e foi encaminhada para você:'
    : `Nova justificativa ${extra.modalidade === 'antecipada' ? '(pedido antecipado) ' : ''}aguardando aprovação${extra.niveis > 1 ? ` — etapa ${extra.nivel} de ${extra.niveis}` : ''}:`;
  return {
    assunto: `${extra.ajuste ? '[Ajuste de horário] ' : extra.escalado ? '[Atrasada] ' : ''}Aprovação pendente · ${d.nome} · ${fmtData(d.data)}`,
    html: moldura(
      empresa,
      `<p>${cab}</p>${blocoLinhas(linhas)}${extra.anexo ? '<p><strong>Possui comprovante anexado.</strong></p>' : ''}${botao(empresa, 'Abrir painel de aprovação', link)}`
    ),
    texto: `${cab.replace(/<[^>]+>/g, '')}\n\n${txt(linhas)}\n\nAbrir: ${link}`,
  };
}

export function modeloDecisaoColaborador(
  empresa: Empresa,
  d: DadosLinhas,
  decisao: 'aprovado' | 'recusado',
  motivoRecusa?: string | null
) {
  const linhas = linhasJustificativa(d);
  const titulo = decisao === 'aprovado' ? 'foi aprovada' : 'foi recusada';
  const extra =
    decisao === 'recusado' && motivoRecusa
      ? `<p><strong>Motivo da recusa:</strong> ${esc(motivoRecusa)}</p><p>Em caso de dúvida, procure sua liderança.</p>`
      : '';
  return {
    assunto: `Sua justificativa de ${fmtData(d.data)} ${titulo}`,
    html: moldura(empresa, `<p>Olá, ${esc(d.nome.split(' ')[0])}. Sua justificativa ${titulo}.</p>${blocoLinhas(linhas)}${extra}`),
    texto: `Sua justificativa ${titulo}.\n\n${txt(linhas)}${motivoRecusa ? `\n\nMotivo da recusa: ${motivoRecusa}` : ''}`,
  };
}

export function modeloRecorrencia(empresa: Empresa, nome: string, cracha: string, qtd: number, dias: number, link: string) {
  return {
    assunto: `Alerta de recorrência · ${nome}`,
    html: moldura(
      empresa,
      `<p><strong>${esc(nome)}</strong> (crachá ${esc(cracha)}) chegou a <strong>${qtd} ocorrências nos últimos ${dias} dias</strong>.</p>
       <p>Vale uma conversa de acompanhamento antes que vire um problema maior.</p>${botao(empresa, 'Ver histórico', link)}`
    ),
    texto: `${nome} (crachá ${cracha}) chegou a ${qtd} ocorrências nos últimos ${dias} dias. Ver: ${link}`,
  };
}

export function modeloExtratoMensal(empresa: Empresa, setor: string, mes: string, total: number, minutos: number) {
  return {
    assunto: `Extrato mensal de justificativas · ${setor} · ${mes}`,
    html: moldura(
      empresa,
      `<p>Segue em anexo o extrato de justificativas do setor <strong>${esc(setor)}</strong> referente a <strong>${esc(mes)}</strong>.</p>
       <p>Total de ocorrências válidas: <strong>${total}</strong><br>Tempo fora da jornada: <strong>${esc(fmtMinutos(minutos))}</strong></p>
       <p>O arquivo abre direto no Excel.</p>`
    ),
    texto: `Extrato de ${setor} (${mes}) em anexo. Ocorrências: ${total}. Tempo fora da jornada: ${fmtMinutos(minutos)}.`,
  };
}

/** Novo autocadastro aguardando validação da liderança */
export function modeloCadastroPendente(empresa: Empresa, linhas: [string, string][], link: string) {
  return {
    assunto: `Novo cadastro para validar · ${linhas[0]?.[1] ?? ''}`,
    html: moldura(
      empresa,
      `<p>Um colaborador se cadastrou no sistema de justificativas e aguarda a sua validação:</p>${blocoLinhas(linhas)}
       <p>Confira se a pessoa é mesmo da sua equipe antes de aprovar. Até lá, ela não consegue entrar.</p>${botao(empresa, 'Validar cadastro', link)}`
    ),
    texto: `Novo cadastro aguardando validação:\n\n${txt(linhas)}\n\nValidar: ${link}`,
  };
}

/** Resposta do cadastro para o colaborador */
export function modeloCadastroDecidido(empresa: Empresa, nome: string, aprovado: boolean, motivo: string | null, link: string) {
  const primeiro = nome.split(' ')[0];
  return aprovado
    ? {
        assunto: 'Seu cadastro foi aprovado',
        html: moldura(empresa, `<p>Olá, ${esc(primeiro)}. Seu cadastro foi validado. Já pode entrar com seu crachá e PIN.</p>${botao(empresa, 'Entrar', link)}`),
        texto: `Olá, ${primeiro}. Seu cadastro foi validado. Entre com seu crachá e PIN: ${link}`,
      }
    : {
        assunto: 'Seu cadastro não foi aprovado',
        html: moldura(empresa, `<p>Olá, ${esc(primeiro)}. Seu cadastro não foi aprovado${motivo ? `: <strong>${esc(motivo)}</strong>` : '.'}</p><p>Procure sua liderança ou o RH.</p>`),
        texto: `Olá, ${primeiro}. Seu cadastro não foi aprovado${motivo ? `: ${motivo}` : '.'} Procure sua liderança ou o RH.`,
      };
}

// ------------------------------------------------------------------
// Ciclo do piloto
// ------------------------------------------------------------------
export function modeloFimPiloto(empresa: Empresa, dias: number, fim: string) {
  return {
    assunto: `Seu piloto termina em ${dias} dia(s) · ${empresa.nome}`,
    html: moldura(
      empresa,
      `<p>O período de piloto do sistema de justificativas termina em <strong>${esc(fim)}</strong> (${dias} dia(s)).</p>
       <p>Para continuar usando normalmente, contrate a assinatura antes dessa data. Se não houver assinatura:</p>
       <ul><li>a partir do dia seguinte, o sistema fica em <strong>modo somente leitura</strong>: histórico, relatórios e exportação continuam disponíveis, mas não entram justificativas novas;</li>
       <li>30 dias depois, os dados são <strong>excluídos</strong>, com aviso 7 dias antes e comprovante.</li></ul>
       <p>Recomendamos exportar os extratos que quiser guardar.</p>`
    ),
    texto: `O piloto termina em ${fim} (${dias} dia(s)). Sem assinatura: modo somente leitura no dia seguinte (histórico, relatórios e exportação continuam) e exclusão dos dados 30 dias depois, com aviso e comprovante.`,
  };
}

export function modeloSomenteLeitura(empresa: Empresa, exclusao: string) {
  return {
    assunto: `Piloto encerrado: sistema em modo somente leitura · ${empresa.nome}`,
    html: moldura(
      empresa,
      `<p>O piloto terminou e o sistema entrou em <strong>modo somente leitura</strong>.</p>
       <p>Continuam disponíveis: histórico, relatórios, extratos e exportação. Não entram justificativas, aprovações nem cadastros novos.</p>
       <p>Se a assinatura não for contratada, os dados serão <strong>excluídos em ${esc(exclusao)}</strong>. Para reativar, basta contratar: tudo volta como estava.</p>`
    ),
    texto: `O piloto terminou e o sistema está em modo somente leitura (histórico, relatórios e exportação continuam). Sem assinatura, os dados serão excluídos em ${exclusao}.`,
  };
}

export function modeloAvisoExclusao(empresa: Empresa, exclusao: string) {
  return {
    assunto: `Os dados serão excluídos em ${exclusao} · ${empresa.nome}`,
    html: moldura(
      empresa,
      `<p>Lembrete: sem assinatura, os dados do sistema de justificativas serão <strong>excluídos definitivamente em ${esc(exclusao)}</strong>.</p>
       <p>Exporte agora os extratos e relatórios que quiser guardar (painel › Relatórios › Extrato). Depois da exclusão, não é possível recuperar.</p>
       <p>Para manter os dados, contrate a assinatura antes dessa data.</p>`
    ),
    texto: `Os dados serão excluídos definitivamente em ${exclusao}. Exporte o que quiser guardar. Para manter, contrate a assinatura antes.`,
  };
}

export function modeloComprovanteExclusao(nomeEmpresa: string, protocolo: string, quando: string, linhas: [string, string][], hash: string) {
  const corpo = `<p>Comprovante de exclusão de dados · <strong>${esc(nomeEmpresa)}</strong></p>
    <p><strong>Protocolo:</strong> ${esc(protocolo)}<br><strong>Executado em:</strong> ${esc(quando)}</p>
    ${blocoLinhas(linhas)}
    <p style="font-size:13px;color:#5A5F66">Os dados pessoais e os arquivos (comprovantes e fotos) da empresa foram excluídos do banco de dados e do armazenamento, conforme o termo de piloto e a LGPD (art. 16). Cópias de segurança automáticas do provedor expiram no prazo de retenção do próprio provedor. Código de verificação (SHA-256): ${esc(hash)}</p>`;
  return {
    assunto: `Comprovante de exclusão de dados · ${nomeEmpresa} · ${protocolo}`,
    html: `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#16191D;max-width:600px;margin:0 auto;padding:24px">${corpo}</body></html>`,
    texto: `Comprovante de exclusão de dados · ${nomeEmpresa}\nProtocolo: ${protocolo}\nExecutado em: ${quando}\n${txt(linhas)}\nSHA-256: ${hash}`,
  };
}

/** Resumo diário para gerência/diretoria (liga/desliga em "Minha conta") */
export function modeloResumoDiario(
  empresa: Empresa,
  nome: string,
  dataTxt: string,
  n: { pendentes: number; escaladas: number; aprovadasOntem: number; recusadasOntem: number; avisosHoje: number; falhasEmail: number },
  porSetor: [string, number][],
  link: string
) {
  const linha = (rotulo: string, v: number, destaque = false) =>
    `<tr><td style="padding:6px 16px 6px 0;color:#5B6169">${esc(rotulo)}</td><td style="padding:6px 0;font-weight:600;${destaque && v ? 'color:#A3261B' : ''}">${v}</td></tr>`;
  const setores = porSetor.length
    ? `<p style="margin:16px 0 6px"><strong>Pendentes por setor</strong></p><table style="border-collapse:collapse">${porSetor
        .map(([s, q]) => `<tr><td style="padding:3px 16px 3px 0">${esc(s)}</td><td style="padding:3px 0;font-weight:600">${q}</td></tr>`)
        .join('')}</table>`
    : '';
  return {
    assunto: `Resumo do dia · ${n.pendentes} pendente(s) · ${dataTxt}`,
    html: moldura(
      empresa,
      `<p>Bom dia, ${esc(nome.split(' ')[0])}. Aqui está o resumo das justificativas da sua área.</p>
       <table style="border-collapse:collapse">
         ${linha('Aguardando aprovação', n.pendentes, true)}
         ${linha('Paradas além do prazo (escaladas)', n.escaladas, true)}
         ${linha('Aprovadas ontem', n.aprovadasOntem)}
         ${linha('Recusadas ontem', n.recusadasOntem)}
         ${linha('Avisos antecipados para hoje', n.avisosHoje)}
         ${linha('E-mails ao RH com falha', n.falhasEmail, true)}
       </table>${setores}
       ${botao(empresa, 'Abrir o painel', link)}
       <p style="color:#8A8F96;font-size:12px">Para parar de receber, desligue "Resumo diário" em Minha conta.</p>`
    ),
    texto: `Resumo ${dataTxt}: ${n.pendentes} pendente(s), ${n.escaladas} escalada(s), ${n.aprovadasOntem} aprovada(s) e ${n.recusadasOntem} recusada(s) ontem, ${n.avisosHoje} aviso(s) para hoje, ${n.falhasEmail} falha(s) de e-mail. ${link}`,
  };
}
