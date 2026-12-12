import 'server-only';
import type { Db } from './supabase-admin';
import { processarCicloPiloto, bloqueioEscrita } from './piloto';
import { auditar, SISTEMA } from './auditoria';
import { enviarEmail, listaEmails, modeloExtratoMensal, modeloResumoDiario } from './email';
import { gerarCsv, minutosPerdidos, nomeArquivo, type LinhaRel } from './relatorio';
import { agoraNoFuso } from './tempo';
import { urlApp, type Empresa } from './empresa';
import { enviarEmailsAgendados } from './fluxo';
import { enviarPushColab } from './canais';
import { CARGOS_AMPLOS } from './tipos';

/**
 * Rotina diária RETOMÁVEL, empresa por empresa.
 * Cada empresa processada no dia recebe rotina_diaria_em = hoje. Se o tempo da execução acabar
 * (muitas empresas), a rotina de 15 min continua de onde parou. Nenhuma empresa fica sem rodar
 * e nenhuma roda duas vezes no mesmo dia.
 */

/** Orçamento de tempo da rotina: ?prazo_ms= (teste), ROTINA_PRAZO_MS ou o padrão */
export function prazoMs(req: Request, padrao: number) {
  const q = Number(new URL(req.url).searchParams.get('prazo_ms'));
  return q >= 0 && new URL(req.url).searchParams.has('prazo_ms') ? q : Number(process.env.ROTINA_PRAZO_MS) || padrao;
}

export function prazo(ms: number) {
  const fim = Date.now() + ms;
  return () => Date.now() < fim;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Retenção LGPD: apaga justificativas (e comprovantes) mais antigas que o prazo da empresa */
export async function aplicarRetencao(db: Db, e: Empresa) {
  const corte = new Date();
  corte.setFullYear(corte.getFullYear() - e.retencao_anos);
  const corteData = corte.toISOString().slice(0, 10);
  let apagadas = 0;
  for (let rodada = 0; rodada < 20; rodada++) {
    const { data } = await db.from('justificativas').select('id, anexos(caminho)').eq('empresa_id', e.id).lt('data', corteData).limit(500);
    if (!data?.length) break;
    const caminhos = data.flatMap((j) => ((j.anexos as { caminho: string }[]) ?? []).map((a) => a.caminho));
    for (let i = 0; i < caminhos.length; i += 100) await db.storage.from('anexos').remove(caminhos.slice(i, i + 100));
    await db.from('justificativas').delete().in('id', data.map((j) => j.id));
    apagadas += data.length;
  }
  // Ex-colaboradores desligados há mais tempo que a retenção e sem histórico
  const { data: ex } = await db
    .from('colaboradores')
    .select('id, justificativas(id)')
    .eq('empresa_id', e.id)
    .eq('ativo', false)
    .lt('desligado_em', corteData)
    .limit(1000);
  const semHistorico = (ex ?? []).filter((c) => !((c.justificativas as unknown[]) ?? []).length).map((c) => c.id);
  if (semHistorico.length) await db.from('colaboradores').delete().in('id', semHistorico);
  const { data: aud } = await db.rpc('purgar_auditoria', { p_empresa: e.id, p_antes: corte.toISOString() });
  if (apagadas || semHistorico.length || aud)
    await auditar(db, { empresaId: e.id, ator: SISTEMA, acao: 'lgpd.retencao_aplicada', detalhes: { justificativas: apagadas, colaboradores: semHistorico.length, auditoria: aud } });
}

/** Dia 1: extrato do mês anterior por setor, por e-mail */
export async function extratoMensal(db: Db, e: Empresa) {
  if (!e.exportacao_mensal) return 0;
  const hoje = agoraNoFuso(e.fuso).data;
  const [y, m, d] = hoje.split('-').map(Number);
  if (d > 3) return 0; // tenta nos 3 primeiros dias (caso a tarefa falhe um dia)
  const ano = m === 1 ? y - 1 : y;
  const mes = m === 1 ? 12 : m - 1;
  const chave = `mensal:${e.id}:${ano}-${String(mes).padStart(2, '0')}`;
  const { data: ja } = await db.from('envios_agendados').select('chave').eq('chave', chave).maybeSingle();
  if (ja) return 0;
  const de = `${ano}-${String(mes).padStart(2, '0')}-01`;
  const ate = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  const rotulo = `${MESES[mes - 1]} de ${ano}`;

  const { data: setores } = await db.from('setores').select('id, nome, email_destino').eq('empresa_id', e.id).eq('ativo', true);
  let enviados = 0;
  for (const s of setores ?? []) {
    const destino = listaEmails(s.email_destino || e.email_destino_padrao || process.env.EMAIL_DESTINO);
    if (!destino.length) continue;
    const linhas: LinhaRel[] = [];
    for (let off = 0; off < 50000; off += 1000) {
      const { data } = await db
        .from('justificativas')
        .select('*, decisor:gestores!justificativas_decidido_por_fkey(nome, cargo), anexos(id)')
        .eq('setor_id', s.id)
        .gte('data', de)
        .lte('data', ate)
        .in('status', ['pendente', 'aprovado'])
        .order('data')
        .range(off, off + 999);
      linhas.push(...((data ?? []) as LinhaRel[]));
      if (!data || data.length < 1000) break;
    }
    if (!linhas.length) continue;
    const csv = gerarCsv(linhas, s.nome);
    const msg = modeloExtratoMensal(e, s.nome, rotulo, linhas.length, minutosPerdidos(linhas));
    try {
      await enviarEmail({
        empresa: e,
        to: destino,
        ...msg,
        anexos: [{ filename: `${nomeArquivo(`extrato ${s.nome} ${ano}-${String(mes).padStart(2, '0')}`)}.csv`, content: Buffer.from(csv, 'utf8').toString('base64') }],
      });
      enviados++;
    } catch (x) {
      console.error('extrato mensal', x);
    }
  }
  await db.from('envios_agendados').insert({ chave });
  await auditar(db, { empresaId: e.id, ator: SISTEMA, acao: 'extrato.mensal_enviado', detalhes: { mes: rotulo, setores: enviados } });
  return enviados;
}


/** Resumo do dia para quem ligou "Resumo diário" (padrão: gerência e diretoria) */
export const cargoRecebeResumo = (cargo: string, pref: boolean | null | undefined) => pref ?? ['gerente', 'diretoria'].includes(cargo);

export async function resumoDiario(db: Db, e: Empresa, qualquerHora = false) {
  const agora = agoraNoFuso(e.fuso);
  if (!qualquerHora && Number(agora.hora.slice(0, 2)) >= 14) return 0; // só de manhã; se a rotina atrasou muito, pula o dia
  const { data: gs } = await db
    .from('gestores')
    .select('id, nome, email, cargo, resumo_diario, gestor_escopos(setor_id)')
    .eq('empresa_id', e.id)
    .eq('ativo', true)
    .eq('notif_email', true)
    .or('resumo_diario.eq.true,and(resumo_diario.is.null,cargo.in.(gerente,diretoria))');
  if (!gs?.length) return 0;
  const ontemD = new Date(Date.now() - 86400000);
  const ontem = agoraNoFuso(e.fuso, ontemD).data;
  const { data: setores } = await db.from('setores').select('id, nome').eq('empresa_id', e.id);
  const nomeSetor = new Map((setores ?? []).map((s) => [s.id as string, s.nome as string]));
  // uma leitura só por empresa: pendentes + decididas ontem + avisos de hoje + falhas
  const [{ data: pend }, { data: dec }, { data: avisos }, { data: falhas }] = await Promise.all([
    db.from('justificativas').select('setor_id, escalado_em').eq('empresa_id', e.id).eq('status', 'pendente').limit(20000),
    db.from('justificativas').select('setor_id, status').eq('empresa_id', e.id).in('status', ['aprovado', 'recusado']).gte('decidido_em', `${ontem}T00:00:00`).lt('decidido_em', `${agora.data}T00:00:00`).limit(20000),
    db.from('justificativas').select('setor_id').eq('empresa_id', e.id).eq('modalidade', 'antecipada').eq('status', 'aprovado').eq('data', agora.data).limit(20000),
    db.from('justificativas').select('setor_id').eq('empresa_id', e.id).eq('email_enviado', false).not('email_erro', 'is', null).limit(20000),
  ]);
  let n = 0;
  for (const g of gs) {
    const chave = `resumo:${g.id}:${agora.data}`;
    const { data: ja } = await db.from('envios_agendados').select('chave').eq('chave', chave).maybeSingle();
    if (ja) continue;
    const escopo = new Set(((g.gestor_escopos as { setor_id: string }[]) ?? []).map((x) => x.setor_id));
    const todos = escopo.size === 0;
    if (todos && !CARGOS_AMPLOS.includes(g.cargo as string) && !['gerente'].includes(g.cargo as string)) continue;
    const meu = (x: { setor_id: string }) => todos || escopo.has(x.setor_id);
    const p = (pend ?? []).filter(meu);
    const d = (dec ?? []).filter(meu);
    const num = {
      pendentes: p.length,
      escaladas: p.filter((x) => x.escalado_em).length,
      aprovadasOntem: d.filter((x) => x.status === 'aprovado').length,
      recusadasOntem: d.filter((x) => x.status === 'recusado').length,
      avisosHoje: (avisos ?? []).filter(meu).length,
      falhasEmail: (falhas ?? []).filter(meu).length,
    };
    if (!Object.values(num).some(Boolean)) continue;
    const cont = new Map<string, number>();
    for (const x of p) cont.set(x.setor_id, (cont.get(x.setor_id) ?? 0) + 1);
    const porSetor = [...cont.entries()].map(([id, q]) => [nomeSetor.get(id) ?? 'Setor', q] as [string, number]).sort((a, b) => b[1] - a[1]).slice(0, 15);
    const [y, m, dd] = agora.data.split('-');
    const msg = modeloResumoDiario(e, g.nome as string, `${dd}/${m}/${y}`, num, porSetor, `${urlApp()}/painel`);
    try {
      await enviarEmail({ empresa: e, to: listaEmails(g.email as string), ...msg });
      await db.from('envios_agendados').insert({ chave });
      n++;
    } catch (x) {
      console.error('resumo diário', x);
    }
  }
  return n;
}

/** Tudo o que a rotina diária faz para UMA empresa */
export async function processarDiaEmpresa(db: Db, e: Empresa, opts: { resumoQualquerHora?: boolean } = {}) {
  const r: { ciclo?: string | null; extratos: number; emails: number; resumos: number } = { extratos: 0, emails: 0, resumos: 0 };
  r.ciclo = await processarCicloPiloto(db, e).catch((x) => (console.error('ciclo', e.slug, x), null));
  if (r.ciclo === 'excluida') return r;
  await aplicarRetencao(db, e).catch((x) => console.error('retenção', e.slug, x));
  r.extratos = await extratoMensal(db, e).catch((x) => (console.error('mensal', e.slug, x), 0));
  r.emails = await enviarEmailsAgendados(db, e, 200).catch((x) => (console.error('agendados', e.slug, x), 0));
  if (!bloqueioEscrita(e)) r.resumos = await resumoDiario(db, e, opts.resumoQualquerHora).catch((x) => (console.error('resumo', e.slug, x), 0));
  await db.from('empresas').update({ rotina_diaria_em: agoraNoFuso(e.fuso).data }).eq('id', e.id);
  return r;
}

/** Processa as empresas que ainda não rodaram hoje, até o tempo acabar */
/** Lembrete único ao colaborador quando a justificativa segue pendente há mais de 12h */
async function lembrarPendentesColab(db: Db, empresa: Empresa) {
  const limite = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  const { data } = await db
    .from('justificativas')
    .select('id, colaborador_id')
    .eq('empresa_id', empresa.id)
    .eq('status', 'pendente')
    .is('lembrete_colab_em', null)
    .lt('criado_em', limite)
    .limit(300);
  if (!data?.length) return;
  const agora = new Date().toISOString();
  for (const j of data as { id: string; colaborador_id: string }[]) {
    await enviarPushColab(db, [j.colaborador_id], {
      titulo: 'Justificativa ainda não aprovada',
      corpo: 'Talvez sua liderança ainda não tenha visto. Se precisar, avise a ela.',
      url: '/',
    }).catch(() => {});
    await db.from('justificativas').update({ lembrete_colab_em: agora }).eq('id', j.id);
  }
}

export async function continuarRotinaDiaria(db: Db, temTempo: () => boolean, opts: { resumoQualquerHora?: boolean } = {}) {
  const { data: empresas } = await db.from('empresas').select('*').eq('ativo', true).order('rotina_diaria_em', { ascending: true, nullsFirst: true });
  const res = { processadas: 0, faltam: 0, extratos: 0, emails: 0, resumos: 0, ciclo: {} as Record<string, string> };
  for (const e of (empresas ?? []) as Empresa[]) {
    if (e.rotina_diaria_em && e.rotina_diaria_em >= agoraNoFuso(e.fuso).data) continue;
    if (!temTempo()) {
      res.faltam++;
      continue;
    }
    const r = await processarDiaEmpresa(db, e, opts);
    await lembrarPendentesColab(db, e).catch((x) => console.error('lembrete colab', x));
    res.processadas++;
    res.extratos += r.extratos;
    res.emails += r.emails;
    res.resumos += r.resumos;
    if (r.ciclo) res.ciclo[e.slug] = r.ciclo;
  }
  return res;
}

/** Limpezas da plataforma (não dependem de empresa) */
export async function limpezasGerais(db: Db) {
  const agora = new Date().toISOString();
  await db.from('limites').delete().lt('expira_em', agora);
  // Marco Civil: registros de acesso de empresas excluídas ficam 6 meses e depois saem
  await db.from('registros_acesso_retidos').delete().lt('apagar_em', agora);
  // erros já resolvidos há mais de 90 dias
  await db.from('erros_sistema').delete().eq('resolvido', true).lt('ultimo_em', new Date(Date.now() - 90 * 86400000).toISOString());
}
