import 'server-only';
import { createHash } from 'crypto';
import { supabaseAdmin, type Db } from './supabase-admin';

/**
 * Monitoramento profissional, sem serviço pago:
 *  - todo erro (servidor, navegador, rotinas, e-mail) vai para a tabela erros_sistema, agrupado;
 *  - o primeiro de cada tipo (e depois no máximo 1 por hora) gera ALERTA por e-mail e/ou Teams/Slack;
 *  - /api/saude diz se está tudo certo (para UptimeRobot/Better Stack) e o painel /plataforma mostra os detalhes.
 */

export const VERSAO_BANCO_ESPERADA = 31;

export type OrigemErro = 'servidor' | 'navegador' | 'rotina' | 'email';

let ocupado = 0; // evita recursão (um erro ao registrar erro)

function destinosAlerta() {
  const lista = (process.env.ALERTA_EMAILS || process.env.SUPERADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
  return { emails: lista, webhook: process.env.ALERTA_WEBHOOK_URL || process.env.ERRO_WEBHOOK_URL || '' };
}

/** Tira números, ids e e-mails da mensagem para agrupar erros iguais */
function normalizar(msg: string) {
  return msg
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
    .replace(/[^\s@]+@[^\s@]+/g, '<email>')
    .replace(/\d+/g, '#')
    .slice(0, 300);
}

export function textoDoErro(e: unknown): { mensagem: string; detalhe?: string } {
  if (e instanceof Error) return { mensagem: e.message || e.name, detalhe: e.stack?.split('\n').slice(0, 8).join('\n') };
  if (typeof e === 'string') return { mensagem: e };
  try {
    return { mensagem: JSON.stringify(e).slice(0, 1000) };
  } catch {
    return { mensagem: String(e) };
  }
}

async function comPrazo(url: string, init: RequestInit, ms = 5000) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
}

/** Envia o alerta para o operador (e-mail e/ou webhook do Teams/Slack/Discord) */
export async function alertar(titulo: string, linhas: [string, string][], link?: string) {
  const { emails, webhook } = destinosAlerta();
  const texto = `${titulo}\n${linhas.map(([k, v]) => `• ${k}: ${v}`).join('\n')}${link ? `\n${link}` : ''}`;
  const tarefas: Promise<unknown>[] = [];
  if (webhook) {
    tarefas.push(
      comPrazo(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // "text" = Teams (webhook de entrada) e Slack; "content" = Discord
        body: JSON.stringify({ text: texto.replace(/\n/g, '\n\n'), content: texto.slice(0, 1900) }),
      }).catch(() => null)
    );
  }
  const key = process.env.RESEND_API_KEY;
  if (emails.length && key) {
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#16191D">
      <h2 style="color:#A3261B;margin:0 0 12px">${esc(titulo)}</h2>
      <table style="border-collapse:collapse">${linhas
        .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5B6169;vertical-align:top">${esc(k)}</td><td style="padding:4px 0;white-space:pre-wrap">${esc(v)}</td></tr>`)
        .join('')}</table>
      ${link ? `<p><a href="${esc(link)}">Abrir o painel da plataforma</a></p>` : ''}
      <p style="color:#8A8F96;font-size:12px">Alerta automático do Justificativas Digitais. Repetições do mesmo erro são agrupadas (no máximo 1 alerta por hora).</p></div>`;
    tarefas.push(
      comPrazo(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.EMAIL_REMETENTE || 'Justificativas <onboarding@resend.dev>',
          to: emails,
          subject: `[ALERTA] ${titulo}`.slice(0, 180),
          html,
          text: texto,
        }),
      }).catch(() => null)
    );
  }
  await Promise.all(tarefas);
}

/**
 * Registra um erro (agrupado) e alerta o operador na primeira vez / 1x por hora.
 * Nunca lança exceção.
 */
export async function registrarErro(
  e: unknown,
  ctx: { origem?: OrigemErro; rota?: string; empresaId?: string | null; usuario?: string | null; db?: Db; forcar?: boolean } = {}
) {
  if (ocupado > 0) return;
  // o mesmo objeto de erro registrado aqui e depois logado com console.error conta uma vez só
  const vistos = ((globalThis as Record<string, unknown>).__errosVistos ??= new WeakSet()) as WeakSet<object>;
  if (e && typeof e === 'object') {
    if (vistos.has(e) && !ctx.forcar) return;
    vistos.add(e);
  }
  ocupado++;
  try {
    const { mensagem, detalhe } = textoDoErro(e);
    const origem = ctx.origem ?? 'servidor';
    const rota = ctx.rota?.split('?')[0];
    const fp = createHash('sha1').update(`${origem}|${rota ?? ''}|${normalizar(mensagem)}`).digest('hex');
    const db = ctx.db ?? supabaseAdmin();
    const { data, error } = await db.rpc('registrar_erro', {
      p_fp: fp,
      p_origem: origem,
      p_msg: mensagem,
      p_detalhe: detalhe ?? null,
      p_rota: rota ?? null,
      p_empresa: ctx.empresaId ?? null,
      p_usuario: ctx.usuario ?? null,
      p_intervalo_min: 60,
    });
    // Sem a tabela (script 21 não rodado) ainda assim alerta
    const r = (data ?? { alertar: !!error, contagem: 1, novo: true }) as { alertar: boolean; contagem: number; novo: boolean };
    if (!r.alertar) return;
    let empresa = '';
    if (ctx.empresaId) {
      const { data: emp } = await db.from('empresas').select('nome').eq('id', ctx.empresaId).maybeSingle();
      empresa = (emp?.nome as string) ?? '';
    }
    const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');
    await alertar(
      `${r.novo ? 'Novo erro' : `Erro repetido (${r.contagem}x)`}: ${mensagem.slice(0, 90)}`,
      [
        ['Origem', origem],
        ...(rota ? [['Onde', rota] as [string, string]] : []),
        ...(empresa ? [['Empresa', empresa] as [string, string]] : []),
        ...(ctx.usuario ? [['Usuário', ctx.usuario] as [string, string]] : []),
        ['Mensagem', mensagem.slice(0, 600)],
        ['Ocorrências', String(r.contagem)],
        ['Quando', new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })],
      ],
      base ? `${base}/plataforma#saude` : undefined
    );
  } catch {
    /* monitoramento nunca derruba a operação */
  } finally {
    ocupado--;
  }
}

/** Executa uma rotina agendada registrando início, fim, duração e falhas (alerta a partir da 1ª falha) */
export async function registrarRotina<T>(rotina: string, fn: () => Promise<T>): Promise<T> {
  const db = supabaseAdmin();
  const inicio = new Date();
  await db.from('rotinas_execucoes').upsert({ rotina, ultima_inicio: inicio.toISOString() }).then(() => null, () => null);
  try {
    const r = await fn();
    await db
      .from('rotinas_execucoes')
      .update({ ultima_fim: new Date().toISOString(), ultima_ok: true, ultima_msg: JSON.stringify(r).slice(0, 1000), duracao_ms: Date.now() - inicio.getTime(), falhas_seguidas: 0 })
      .eq('rotina', rotina)
      .then(() => null, () => null);
    return r;
  } catch (e) {
    const { data: atual } = await db.from('rotinas_execucoes').select('falhas_seguidas').eq('rotina', rotina).maybeSingle();
    await db
      .from('rotinas_execucoes')
      .update({ ultima_fim: new Date().toISOString(), ultima_ok: false, ultima_msg: textoDoErro(e).mensagem.slice(0, 1000), duracao_ms: Date.now() - inicio.getTime(), falhas_seguidas: ((atual?.falhas_seguidas as number) ?? 0) + 1 })
      .eq('rotina', rotina)
      .then(() => null, () => null);
    await registrarErro(e, { origem: 'rotina', rota: `rotina ${rotina}`, db });
    throw e;
  }
}

export type Verificacao = { id: string; nome: string; nivel: 'ok' | 'atencao' | 'erro'; detalhe: string };

const minutosAtras = (m: number) => new Date(Date.now() - m * 60000).toISOString();

/** Checagem completa do sistema. Usada por /api/saude, pela rotina de 15 min e pelo painel da plataforma. */
export async function verificarSaude(db: Db = supabaseAdmin()) {
  const v: Verificacao[] = [];
  const add = (id: string, nome: string, nivel: Verificacao['nivel'], detalhe: string) => v.push({ id, nome, nivel, detalhe });

  // 1) Banco de dados
  const t0 = Date.now();
  const { error: eDb } = await db.from('empresas').select('id', { head: true, count: 'exact' }).limit(1);
  const ms = Date.now() - t0;
  if (eDb) {
    add('banco', 'Banco de dados', 'erro', `Sem resposta: ${eDb.message}`);
    return resumo(v, ms);
  }
  add('banco', 'Banco de dados', ms > 1500 ? 'atencao' : 'ok', `respondeu em ${ms} ms`);

  // 2) Scripts SQL em dia
  const { data: ver, error: eVer } = await db.from('versoes_banco').select('numero').order('numero', { ascending: false }).limit(1);
  const versao = (ver?.[0]?.numero as number) ?? 0;
  if (eVer || versao < VERSAO_BANCO_ESPERADA)
    add('versao', 'Scripts do banco', 'erro', `O banco está na versão ${eVer ? 'anterior ao 21' : versao}; o sistema espera ${VERSAO_BANCO_ESPERADA}. Rode os scripts que faltam no Supabase.`);
  else add('versao', 'Scripts do banco', 'ok', `versão ${versao}`);

  // 3) Configuração de e-mail
  const rem = process.env.EMAIL_REMETENTE ?? '';
  if (!process.env.RESEND_API_KEY) add('email_config', 'E-mail (Resend)', 'erro', 'RESEND_API_KEY não configurada na Vercel.');
  else if (!rem || /resend\.dev/i.test(rem)) add('email_config', 'E-mail (Resend)', 'atencao', 'Remetente de teste (onboarding@resend.dev): só entrega para o dono da conta. Verifique um domínio.');
  else add('email_config', 'E-mail (Resend)', 'ok', `remetente ${rem.replace(/.*</, '').replace('>', '')}`);

  // 4) Tarefas agendadas configuradas
  if (!process.env.CRON_SECRET) add('cron_config', 'Rotinas agendadas', 'erro', 'CRON_SECRET não configurado: as rotinas não rodam.');

  const [falhas, fila, perguntas, rotinas, erros] = await Promise.all([
    db.from('justificativas').select('id', { head: true, count: 'exact' }).not('email_erro', 'is', null).eq('email_enviado', false).gte('email_erro_em', minutosAtras(24 * 60)),
    db.from('justificativas').select('id', { head: true, count: 'exact' }).eq('status', 'aprovado').eq('email_agendado', true).eq('email_enviado', false).lt('email_liberar_em', minutosAtras(120)),
    db.from('justificativas').select('id', { head: true, count: 'exact' }).eq('status', 'aprovado').eq('pergunta_enviada', false).lt('pergunta_em', minutosAtras(120)),
    db.from('rotinas_execucoes').select('*'),
    db.from('erros_sistema').select('id, contagem', { count: 'exact' }).eq('resolvido', false).gte('ultimo_em', minutosAtras(24 * 60)),
  ]);

  // 5) E-mails ao RH com falha
  const nF = falhas.count ?? 0;
  add('email_falhas', 'E-mails ao RH (24 h)', nF ? 'erro' : 'ok', nF ? `${nF} e-mail(s) não enviado(s) — veja o motivo no cartão da justificativa` : 'nenhuma falha');

  // 6) Fila parada
  const nQ = fila.count ?? 0;
  const nP = perguntas.count ?? 0;
  add('fila', 'Fila de envios', nQ || nP ? 'atencao' : 'ok', nQ || nP ? `${nQ} e-mail(s) e ${nP} pergunta(s) à gestão atrasados há mais de 2 h — a rotina de 15 min está rodando?` : 'em dia');

  // 7) Última execução das rotinas
  const rs = (rotinas.data ?? []) as { rotina: string; ultima_inicio: string | null; ultima_fim: string | null; ultima_ok: boolean | null; ultima_msg: string | null; falhas_seguidas: number }[];
  const porNome = Object.fromEntries(rs.map((r) => [r.rotina, r]));
  // idade da última execução (conta a que está rodando agora, se começou depois da última que terminou)
  const idade = (r?: { ultima_inicio: string | null; ultima_fim: string | null }) => {
    const t = Math.max(r?.ultima_fim ? new Date(r.ultima_fim).getTime() : 0, r?.ultima_inicio ? new Date(r.ultima_inicio).getTime() : 0);
    return t ? (Date.now() - t) / 60000 : Infinity;
  };
  const d = porNome.diario;
  if (!d) add('rotina_diario', 'Rotina diária', 'atencao', 'ainda não rodou');
  else if (d.ultima_ok === false) add('rotina_diario', 'Rotina diária', 'erro', `última execução falhou: ${d.ultima_msg ?? ''}`);
  else if (idade(d) > 26 * 60) add('rotina_diario', 'Rotina diária', 'erro', `não roda há ${Math.round(idade(d) / 60)} h`);
  else add('rotina_diario', 'Rotina diária', 'ok', `rodou há ${Math.round(idade(d) / 60)} h`);
  const em = porNome.emails;
  if (em) {
    if (em.ultima_ok === false) add('rotina_emails', 'Rotina de 15 min', 'erro', `última execução falhou: ${em.ultima_msg ?? ''}`);
    else if (idade(em) > 60) add('rotina_emails', 'Rotina de 15 min', 'atencao', `não roda há ${Math.round(idade(em))} min (agendamento do Supabase ativo?)`);
    else add('rotina_emails', 'Rotina de 15 min', 'ok', `rodou há ${Math.round(idade(em))} min`);
  }

  // 8) Erros abertos
  const nE = erros.count ?? 0;
  const total = (erros.data ?? []).reduce((s, x) => s + ((x.contagem as number) ?? 0), 0);
  add('erros', 'Erros nas últimas 24 h', nE ? 'atencao' : 'ok', nE ? `${nE} tipo(s) de erro em aberto (${total} ocorrência(s))` : 'nenhum');

  return resumo(v, ms);
}

function resumo(v: Verificacao[], ms: number) {
  const status = v.some((x) => x.nivel === 'erro') ? 'erro' : v.some((x) => x.nivel === 'atencao') ? 'atencao' : 'ok';
  return { status, ms, verificado_em: new Date().toISOString(), verificacoes: v };
}

/**
 * Chamado pela rotina de 15 min: se algo passou a dar erro, alerta (1 vez por problema a cada 6 h).
 */
export async function alertarSaude(db: Db = supabaseAdmin()) {
  const s = await verificarSaude(db);
  const problemas = s.verificacoes.filter((x) => x.nivel === 'erro');
  for (const p of problemas) {
    // agrupa pela chave do problema (erro de rotina/servidor já alerta sozinho)
    if (p.id === 'erros') continue;
    const fp = `saude:${p.id}`;
    const { data } = await db.rpc('registrar_erro', {
      p_fp: fp, p_origem: 'rotina', p_msg: `${p.nome}: ${p.detalhe}`, p_detalhe: null, p_rota: 'verificação de saúde', p_empresa: null, p_usuario: null, p_intervalo_min: 360,
    });
    if ((data as { alertar?: boolean } | null)?.alertar) {
      const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');
      await alertar(`Problema no sistema: ${p.nome}`, [['Situação', p.detalhe], ['Quando', new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })]], base ? `${base}/plataforma#saude` : undefined);
    }
  }
  // problemas que sumiram: marca como resolvidos
  const ativos = new Set(problemas.map((p) => `saude:${p.id}`));
  const { data: abertos } = await db.from('erros_sistema').select('id, fingerprint').like('fingerprint', 'saude:%').eq('resolvido', false);
  const resolver = (abertos ?? []).filter((a) => !ativos.has(a.fingerprint as string)).map((a) => a.id);
  if (resolver.length) await db.from('erros_sistema').update({ resolvido: true, resolvido_em: new Date().toISOString() }).in('id', resolver);
  return s;
}
