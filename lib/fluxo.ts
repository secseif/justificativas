import 'server-only';
import { registrarErro } from './monitor';
import type { Db } from './supabase-admin';
import type { Empresa } from './empresa';
import { urlApp } from './empresa';
import type { ColabCtx } from './sessao-colab';
import type { GestorCtx } from './gestor';
import { pessoaCobre, podeVer } from './gestor';
import { auditar, SISTEMA, type Ator } from './auditoria';
import { gestoresQueCobrem, type Destinatario } from './destinatarios';
import {
  enviarEmail, listaEmails, modeloAprovado, modeloAprovadoLote, modeloPendente, modeloDecisaoColaborador, modeloRecorrencia,
  explicarErroEmail, modeloPrevisto, modeloCancelamento, modeloRetificacao, modeloRecusa, modeloLembreteConfirmacao, modeloPerguntaGestao, type ExtraOficial,
} from './email';
import { avaliarOrigem, type Local } from './presenca';
import { bloqueioEscrita } from './piloto';
import { enviarPush, enviarPushColab, enviarWhatsapp, enviarTeams } from './canais';
import { notificarGestores, notificarColaborador } from './notificacoes';
import { dispararEvento, justificativaParaIntegracao } from './webhooks';
import { calcularMinutos } from './minutos';
import { coerenciaTurno, horariosDoTurno } from './coerencia';
import { agoraNoFuso, diffMin, diffDias, emHorarioAdministrativo, proximoExpediente, instanteNoFuso, dataHoraNoFuso } from './tempo';
import { RE_DATA, RE_HORA, texto as textoLimpo } from './http';
import { CARGOS, tipoInfo, rotuloCampo, nomeOcorrencia, camposDe, opcaoInfo, fmtData, CARGOS_APROVAM, CARGOS_AVISO_COLAB, CARGOS_ESCALONAMENTO, CARGOS_ADMIN, ESCADA, cargosAcimaDe, nivelDoCargo, type DadosLinhas } from './tipos';

export type Just = {
  id: string;
  empresa_id: string;
  colaborador_id: string;
  setor_id: string;
  area_id: string | null;
  area_nome: string | null;
  solicitante_cargo: string | null;
  solicitante_nivel: number;
  turno_id: string;
  turno_nome: string;
  colaborador_nome: string;
  colaborador_cracha: string;
  data: string;
  tipo: string;
  situacao?: string | null;
  hora_chegada: string | null;
  hora_saida: string | null;
  hora_retorno: string | null;
  hora_fim?: string | null;
  horario_estimado?: boolean;
  horario_confirmado_por?: string | null;
  horario_confirmado_em?: string | null;
  minutos: number | null;
  categoria: string;
  motivo: string;
  motivo_sensivel: boolean;
  exige_anexo: boolean;
  modalidade: string;
  canal: string;
  status: string;
  nivel_atual: number;
  niveis_exigidos: number;
  cargos_nivel1: string[];
  cargos_nivel2: string[] | null;
  motivo_recusa: string | null;
  decidido_por: string | null;
  decidido_em: string | null;
  email_enviado: boolean;
  email_agendado?: boolean;
  escalado_em: string | null;
  recorrente: boolean;
  criado_em: string;
  decidido_por_desc?: string | null;
  recusa_obs_interna?: string | null;
  previsto_chegada?: string | null;
  horario_a_informar?: boolean;
  previsto_saida?: string | null;
  previsto_retorno?: string | null;
  email_liberar_em?: string | null;
  previsto_pendente?: boolean;
  previsto_enviado_em?: string | null;
  email_oficial_em?: string | null;
  email_extra_pendente?: string | null;
  lembrete_em?: string | null;
  lembrete_enviado?: boolean;
  confirmacao?: string | null;
  confirmado_em?: string | null;
  confirmado_por_desc?: string | null;
  confirmacao_origem?: { texto?: string; motivo_fora?: string | null } | null;
  confirmado_fora?: boolean;
  ajuste_horario?: boolean;
  declaracao?: string | null;
  declaracao_em?: string | null;
  declaracao_horas?: Record<string, string> | null;
  declaracao_origem?: { texto?: string } | null;
  pergunta_em?: string | null;
  pergunta_enviada?: boolean;
  pergunta_escalada?: boolean;
};

const hm = (h?: string | null) => (h ? h.slice(0, 5) : '');
const PREVISTO_DE = { hora_chegada: 'previsto_chegada', hora_saida: 'previsto_saida', hora_retorno: 'previsto_retorno' } as const;
type CampoPrev = keyof typeof PREVISTO_DE;
/** Campos que podem ter previsão (aviso antecipado). O esquecimento nunca é antecipado. */
const camposPrev = (tipo: string) => (tipoInfo(tipo)?.campos ?? []).filter((c): c is CampoPrev => c in PREVISTO_DE);

/** [["Chegada", "previsto 08:00 → real 08:20"]] para os campos que mudaram */
function mudancasHorario(j: Just): [string, string][] {
  const out: [string, string][] = [];
  for (const c of camposPrev(j.tipo)) {
    const prev = j[PREVISTO_DE[c]];
    if (prev && hm(prev) !== hm(j[c])) out.push([rotuloCampo(j.tipo, c), `previsto ${hm(prev)} → real ${hm(j[c])}`]);
  }
  return out;
}

/** A pergunta que a gestão responde no dia, conforme a ocorrência */
export function perguntaDoDia(j: Pick<Just, 'tipo' | 'colaborador_nome' | 'hora_chegada' | 'hora_saida'>) {
  const n = j.colaborador_nome.split(' ')[0];
  if (j.tipo === 'falta') return `${n} veio trabalhar?`;
  if (j.tipo === 'chegada_atrasada' && !j.hora_chegada) return `${n} avisou que chegaria atrasado: que horas chegou?`;
  if (j.tipo === 'chegada_atrasada') return `${n} chegou às ${hm(j.hora_chegada)}, como avisou?`;
  if (j.tipo === 'chegada_adiantada') return `${n} chegou às ${hm(j.hora_chegada)}, como avisou?`;
  if (j.tipo === 'saida_antecipada' || j.tipo === 'saida_tardia') return `${n} saiu às ${hm(j.hora_saida)}, como avisou?`;
  if (j.tipo === 'saida_expediente') return `${n} saiu no meio do expediente como avisou?`;
  return `${n} fez o intervalo como avisou?`;
}

/** Hora "de parede" em que a ocorrência acontece (para falta, o início do turno) */
function horaDoEvento(j: Just, inicioTurno?: string | null) {
  if (j.tipo === 'saida_antecipada' || j.tipo === 'saida_tardia') return hm(j.hora_saida);
  if (j.tipo === 'intervalo' || j.tipo === 'saida_expediente') return hm(j.hora_retorno ?? j.hora_saida);
  if (j.tipo === 'falta') return hm(inicioTurno) || '00:00';
  return hm(j.hora_chegada) || '00:00';
}

type Setor = { id: string; nome: string; email_destino: string | null; email_copia: string | null; teams_webhook_url: string | null };

export class ErroNegocio extends Error {
  constructor(msg: string, public status = 400, public extra?: Record<string, unknown>) {
    super(msg);
  }
}

function dadosLinhas(j: Just, setor?: string | null): DadosLinhas {
  return {
    data: j.data,
    tipo: j.tipo,
    situacao: j.situacao,
    hora_chegada: j.hora_chegada,
    hora_saida: j.hora_saida,
    hora_retorno: j.hora_retorno,
    hora_fim: j.hora_fim,
    horario_estimado: j.horario_estimado,
    horario_confirmado_por: j.horario_confirmado_por,
    categoria: j.categoria,
    motivo: j.motivo,
    nome: j.colaborador_nome,
    cracha: j.colaborador_cracha,
    turno: j.turno_nome,
    setor,
    minutos: j.minutos,
  };
}

async function carregarSetor(db: Db, id: string) {
  const { data } = await db.from('setores').select('id, nome, email_destino, email_copia, teams_webhook_url').eq('id', id).maybeSingle();
  return data as Setor | null;
}

async function temAnexo(db: Db, justId: string) {
  const { count } = await db.from('anexos').select('id', { count: 'exact', head: true }).eq('justificativa_id', justId);
  return (count ?? 0) > 0;
}

/** Quem recebe os avisos: de colaborador, só líder/analista/coordenação/supervisão; de gestão, os cargos acima */
function cargosAvisar(j: Pick<Just, 'solicitante_cargo'>, cargos: string[]) {
  if (j.solicitante_cargo) return cargosAcimaDe(j.solicitante_cargo, cargos);
  const f = cargos.filter((c) => CARGOS_AVISO_COLAB.includes(c));
  return f.length ? f : cargos;
}

function cargosDaEtapa(j: Just) {
  const base = j.nivel_atual === 1 ? j.cargos_nivel1 : j.cargos_nivel2 ?? [];
  return j.escalado_em ? [...new Set([...base, ...CARGOS_ESCALONAMENTO])] : base;
}

// ------------------------------------------------------------------
// Avisos
// ------------------------------------------------------------------
async function avisarGestores(
  db: Db,
  empresa: Empresa,
  dest: Destinatario[],
  email: { assunto: string; html: string; texto: string } | null,
  push: { titulo: string; corpo: string; url: string },
  whats: { modelo?: string; params: string[] }
) {
  const tarefas: Promise<unknown>[] = [];
  const emails = dest.filter((d) => d.notif_email).map((d) => d.email);
  if (email && emails.length) {
    // um e-mail por pessoa (não expõe a lista de destinatários)
    for (const e of emails) tarefas.push(enviarEmail({ empresa, to: [e], ...email }).catch((x) => console.error('email', x)));
  }
  tarefas.push(enviarPush(db, dest.filter((d) => d.notif_push).map((d) => d.id), push).catch((x) => console.error('push', x)));
  for (const d of dest.filter((x) => x.notif_whatsapp && x.telefone)) {
    tarefas.push(enviarWhatsapp(d.telefone!, whats.modelo, whats.params).catch((x) => console.error('wa', x)));
  }
  await Promise.all(tarefas);
}

export async function avisarPendente(db: Db, empresa: Empresa, j: Just, escalado = false) {
  const setor = await carregarSetor(db, j.setor_id);
  const cargos = escalado ? cargosAcimaDe(j.solicitante_cargo, CARGOS_ESCALONAMENTO) : cargosAvisar(j, cargosDaEtapa(j));
  const dest = await gestoresQueCobrem(db, empresa.id, j.setor_id, j.turno_id, cargos, j.area_id);
  const link = `${urlApp()}/painel`;
  const anexo = await temAnexo(db, j.id);
  const tipo = nomeOcorrencia(j.tipo, j.situacao);
  const email = modeloPendente(empresa, dadosLinhas(j, setor?.nome), link, {
    nivel: j.nivel_atual,
    niveis: j.niveis_exigidos,
    anexo,
    modalidade: j.modalidade,
    escalado,
    ajuste: j.ajuste_horario ? mudancasHorario(j).map(([k, v]) => `${k}: ${v}`).join('; ') || 'horário real informado' : null,
  });
  await avisarGestores(
    db,
    empresa,
    dest,
    email,
    { titulo: escalado ? 'Justificativa atrasada' : 'Nova justificativa', corpo: `${j.colaborador_nome} · ${tipo} · ${fmtData(j.data)}`, url: '/painel' },
    { modelo: process.env.WHATSAPP_MODELO_PENDENTE, params: [j.colaborador_nome, tipo, fmtData(j.data), link] }
  );
  await notificarGestores(db, dest.map((d) => d.id), {
    empresaId: empresa.id,
    tipo: escalado ? 'atrasada' : 'pendente',
    titulo: escalado ? 'Justificativa atrasada' : 'Nova justificativa para aprovar',
    corpo: `${j.colaborador_nome} · ${tipo} · ${fmtData(j.data)}`,
    url: '/painel',
    justificativaId: j.id,
  });
  await enviarTeams(
    setor?.teams_webhook_url || empresa.teams_webhook_url,
    `${escalado ? 'Atrasada: ' : ''}justificativa aguardando aprovação`,
    [
      ['Colaborador', `${j.colaborador_nome} (${j.colaborador_cracha})`],
      ['Setor / turno', `${setor?.nome ?? ''} · ${j.turno_nome}`],
      ['Ocorrência', tipo],
      ['Data', fmtData(j.data)],
      ['Motivo', j.categoria],
    ],
    link
  );
  return dest.length;
}

async function avisarColaborador(db: Db, empresa: Empresa, j: Just, decisao: 'aprovado' | 'recusado') {
  const { data: c } = await db.from('colaboradores').select('email, telefone').eq('id', j.colaborador_id).maybeSingle();
  if (!c) return;
  const setor = await carregarSetor(db, j.setor_id);
  const m = modeloDecisaoColaborador(empresa, dadosLinhas(j, setor?.nome), decisao, j.motivo_recusa);
  if (c.email) await enviarEmail({ empresa, to: listaEmails(c.email), ...m }).catch((e) => console.error('email colab', e));
  if (c.telefone)
    await enviarWhatsapp(c.telefone, process.env.WHATSAPP_MODELO_DECISAO, [
      j.colaborador_nome.split(' ')[0],
      fmtData(j.data),
      decisao === 'aprovado' ? 'APROVADA' : 'RECUSADA',
      j.motivo_recusa || '-',
    ]).catch((e) => console.error('wa colab', e));
  const avisoColab = decisao === 'aprovado'
    ? { titulo: 'Justificativa aprovada', corpo: `${fmtData(j.data)} · enviada ao RH/DP.`, url: '/' }
    : { titulo: 'Justificativa recusada', corpo: j.motivo_recusa ? `${fmtData(j.data)}: ${j.motivo_recusa}` : fmtData(j.data), url: '/' };
  await enviarPushColab(db, [j.colaborador_id], avisoColab).catch((e) => console.error('push colab', e));
  await notificarColaborador(db, j.colaborador_id, { empresaId: empresa.id, tipo: decisao === 'aprovado' ? 'aprovada' : 'recusada', ...avisoColab, justificativaId: j.id });
}

/** Para quem vão os e-mails do RH (oficial, previsto, cancelamento, retificação) */
async function destinosRH(db: Db, empresa: Empresa, j: Just) {
  const setor = await carregarSetor(db, j.setor_id);
  const destino = listaEmails(setor?.email_destino || empresa.email_destino_padrao || process.env.EMAIL_DESTINO);
  if (!destino.length) throw new ErroNegocio('Nenhum e-mail de destino configurado (setor, empresa ou EMAIL_DESTINO).');
  const cc = new Set<string>();
  if ((process.env.EMAIL_COPIA_GESTORES ?? 'true') === 'true') {
    const g = await gestoresQueCobrem(db, empresa.id, j.setor_id, j.turno_id, cargosAvisar(j, CARGOS_APROVAM), j.area_id);
    for (const x of g) cc.add(x.email.toLowerCase());
  }
  // Cópias fixas da empresa (Configurações) + do setor (Setores)
  for (const e of listaEmails(empresa.email_copia)) cc.add(e.toLowerCase());
  for (const e of listaEmails(setor?.email_copia)) cc.add(e.toLowerCase());
  return { setor, destino, cc: [...cc] };
}

/** E-mail oficial para o RH/DP depois da aprovação final */
async function dadosOficial(db: Db, empresa: Empresa, j: Just) {
  const { setor, destino, cc } = await destinosRH(db, empresa, j);
  const { data: aps } = await db
    .from('aprovacoes')
    .select('nivel, gestor_desc, gestores!aprovacoes_gestor_id_fkey(nome, cargo)')
    .eq('justificativa_id', j.id)
    .eq('decisao', 'aprovado')
    .order('nivel');
  const vistos = new Set<string>();
  const aprovadores = (aps ?? [])
    .map((a) => {
      const x = a as unknown as { gestor_desc: string | null; gestores: { nome: string; cargo: string } | null };
      return x.gestores ? { ...x.gestores, desc: x.gestor_desc } : null;
    })
    .filter((a): a is { nome: string; cargo: string; desc: string | null } => {
      if (!a) return false;
      const chave = a.desc ?? a.nome;
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
  const extra: ExtraOficial = { enviadaEm: j.criado_em ? dataHoraNoFuso(empresa.fuso, new Date(j.criado_em)) : null };
  let confirmacao = j.confirmacao ?? null;
  if (j.modalidade === 'antecipada') {
    const m = mudancasHorario(j);
    if (m.length) extra.previstos = m;
    if (j.confirmacao && j.confirmacao !== 'nao_confirmada' && j.confirmado_por_desc)
      extra.confirmacao = `${j.tipo === 'falta' ? 'Falta confirmada' : j.confirmacao === 'confirmada' ? 'Confirmado que ocorreu como avisado' : 'Horário real confirmado'} por ${j.confirmado_por_desc}, ${j.confirmacao_origem?.texto ?? ''}${j.confirmado_fora ? ' (confirmado fora da unidade)' : ''}.`;
    else if (j.tipo === 'falta') extra.confirmacao = 'Falta avisada com antecedência; não houve registro de comparecimento no dia.';
    else {
      extra.naoConfirmado = true;
      confirmacao = 'nao_confirmada';
    }
  }
  return { setor, destino, cc, aprovadores, extra, confirmacao, dados: dadosLinhas(j, setor?.nome) };
}

export async function enviarEmailFinal(db: Db, empresa: Empresa, j: Just) {
  let d;
  try {
    d = await dadosOficial(db, empresa, j);
  } catch (e) {
    await db.from('justificativas').update({ email_erro: explicarErroEmail(e), email_erro_em: new Date().toISOString() }).eq('id', j.id);
    throw e;
  }
  const m = modeloAprovado(empresa, d.dados, d.aprovadores, d.extra);
  try {
    await enviarEmail({ empresa, to: d.destino, cc: d.cc, ...m });
  } catch (e) {
    await db.from('justificativas').update({ email_erro: explicarErroEmail(e), email_erro_em: new Date().toISOString() }).eq('id', j.id);
    await registrarErro(e, { origem: 'email', rota: 'e-mail oficial ao RH', empresaId: empresa.id, db });
    throw e;
  }
  await db
    .from('justificativas')
    .update({ email_enviado: true, email_agendado: false, email_oficial_em: new Date().toISOString(), confirmacao: d.confirmacao, email_erro: null, email_erro_em: null })
    .eq('id', j.id);
}

/**
 * Modo "ao aprovar em lote": pega as justificativas (destas ids) que ficaram prontas
 * para o RH, agrupa por setor+turno+dia e manda agora — uma por grupo (grupo de 1 = modelo normal).
 */
export async function enviarAprovadasAgora(db: Db, empresa: Empresa, ids: string[]) {
  if (!ids.length) return 0;
  const { data } = await db
    .from('justificativas')
    .select('*')
    .in('id', ids)
    .eq('status', 'aprovado')
    .eq('email_agendado', true)
    .eq('email_enviado', false);
  const prontos = (data ?? []) as Just[];
  const grupos = new Map<string, Just[]>();
  for (const j of prontos) {
    const k = `${j.setor_id ?? ''}|${j.turno_id ?? ''}|${j.data}`;
    const g = grupos.get(k);
    if (g) g.push(j);
    else grupos.set(k, [j]);
  }
  let n = 0;
  for (const grupo of grupos.values()) {
    const travadas: Just[] = [];
    for (const j of grupo) {
      const { data: pego } = await db
        .from('justificativas')
        .update({ email_agendado: false })
        .eq('id', j.id)
        .eq('email_agendado', true)
        .eq('email_enviado', false)
        .select('*')
        .maybeSingle();
      if (pego) travadas.push(pego as Just);
    }
    if (!travadas.length) continue;
    try {
      await enviarEmailFinalLote(db, empresa, travadas);
      n += travadas.length;
    } catch (e) {
      console.error('enviar aprovadas agora', e);
      for (const j of travadas) await db.from('justificativas').update({ email_agendado: true }).eq('id', j.id);
    }
  }
  return n;
}

/** Envia várias justificativas (mesmo setor/turno/dia) num único e-mail. Com só uma, usa o modelo normal. */
export async function enviarEmailFinalLote(db: Db, empresa: Empresa, lista: Just[]) {
  if (lista.length === 1) return enviarEmailFinal(db, empresa, lista[0]);
  const montados: { j: Just; d: Awaited<ReturnType<typeof dadosOficial>> }[] = [];
  for (const j of lista) {
    try {
      montados.push({ j, d: await dadosOficial(db, empresa, j) });
    } catch (e) {
      await db.from('justificativas').update({ email_erro: explicarErroEmail(e), email_erro_em: new Date().toISOString() }).eq('id', j.id);
      throw e;
    }
  }
  const base = montados[0].d;
  const cc = [...new Set(montados.flatMap((x) => x.d.cc))];
  const m = modeloAprovadoLote(
    empresa,
    { setor: base.dados.setor ?? null, turno: base.dados.turno, data: base.dados.data, total: montados.length },
    montados.map((x) => ({ d: x.d.dados, aprovadores: x.d.aprovadores, extra: x.d.extra }))
  );
  try {
    await enviarEmail({ empresa, to: base.destino, cc, ...m });
  } catch (e) {
    for (const x of montados) await db.from('justificativas').update({ email_erro: explicarErroEmail(e), email_erro_em: new Date().toISOString() }).eq('id', x.j.id);
    await registrarErro(e, { origem: 'email', rota: 'e-mail oficial ao RH (lote)', empresaId: empresa.id, db });
    throw e;
  }
  const agora = new Date().toISOString();
  for (const x of montados)
    await db
      .from('justificativas')
      .update({ email_enviado: true, email_agendado: false, email_oficial_em: agora, confirmacao: x.d.confirmacao, email_erro: null, email_erro_em: null })
      .eq('id', x.j.id);
}

/**
 * Quando a empresa agrupa e-mails, calcula quando o lote deste item deve sair:
 * fim do turno (modo 'turno') ou fim do expediente (modo 'dia'). Devolve null se
 * for individual ou se o turno/expediente já fechou (aí sai na hora, sozinha).
 */
async function horaLoteEm(db: Db, empresa: Empresa, j: Just): Promise<Date | null> {
  if (empresa.email_agrupar !== 'turno' && empresa.email_agrupar !== 'dia') return null;
  const { data: hoje } = agoraNoFuso(empresa.fuso);
  let hora = (empresa.email_horario_fim || '17:00').slice(0, 5);
  if (empresa.email_agrupar === 'turno' && j.turno_id) {
    const { data: t } = await db.from('turnos').select('fim').eq('id', j.turno_id).maybeSingle();
    if (t?.fim) hora = String(t.fim).slice(0, 5);
  }
  const quando = instanteNoFuso(hoje, hora, empresa.fuso);
  return quando.getTime() > Date.now() ? quando : null;
}

/**
 * Aprovação final: o e-mail oficial para o RH só sai em horário administrativo
 * (e, no aviso antecipado, só depois da ocorrência). Fora disso, fica agendado.
 * Se a empresa agrupa, fica agendado para o fim do turno/expediente.
 */
export async function enviarOuAgendarEmailFinal(db: Db, empresa: Empresa, j: Just): Promise<{ agendado: boolean; quando?: string }> {
  const lote = await horaLoteEm(db, empresa, j);
  if (lote) {
    const existente = j.email_liberar_em ? new Date(j.email_liberar_em) : null;
    const quando = existente && existente.getTime() > lote.getTime() ? existente : lote;
    await db.from('justificativas').update({ email_agendado: true, email_liberar_em: quando.toISOString() }).eq('id', j.id);
    return { agendado: true, quando: `a partir de ${dataHoraNoFuso(empresa.fuso, quando)}` };
  }
  if (j.email_liberar_em && new Date(j.email_liberar_em).getTime() > Date.now()) {
    await db.from('justificativas').update({ email_agendado: true }).eq('id', j.id);
    return { agendado: true, quando: `a partir de ${dataHoraNoFuso(empresa.fuso, new Date(j.email_liberar_em))}` };
  }
  if (emHorarioAdministrativo(empresa)) {
    await enviarEmailFinal(db, empresa, j);
    return { agendado: false };
  }
  // Fora do horário administrativo: fica agendado; sai no início do próximo expediente (o cartão mostra dia e hora)
  await db.from('justificativas').update({ email_agendado: true }).eq('id', j.id);
  return { agendado: true, quando: proximoExpediente(empresa) };
}

const fmtQuando = (empresa: Empresa, iso?: string | null) => (iso ? dataHoraNoFuso(empresa.fuso, new Date(iso)) : null);

async function enviarPrevisto(db: Db, empresa: Empresa, j: Just) {
  const { setor, destino, cc } = await destinosRH(db, empresa, j);
  const m = modeloPrevisto(empresa, dadosLinhas(j, setor?.nome), j.decidido_por_desc ?? 'liderança');
  await enviarEmail({ empresa, to: destino, cc, ...m });
  await db.from('justificativas').update({ previsto_enviado_em: new Date().toISOString() }).eq('id', j.id);
  await auditar(db, { empresaId: empresa.id, ator: SISTEMA, acao: 'email.previsto_enviado', entidade: 'justificativa', entidadeId: j.id, detalhes: { colaborador: j.colaborador_nome, data: j.data, tipo: j.tipo } });
}

async function enviarExtra(db: Db, empresa: Empresa, j: Just, tipo: string) {
  const { setor, destino, cc } = await destinosRH(db, empresa, j);
  const d = dadosLinhas(j, setor?.nome);
  const m =
    tipo === 'recusa'
      ? modeloRecusa(empresa, d, j.motivo_recusa ?? '', j.recusa_obs_interna ?? null, j.decidido_por_desc ?? null, fmtQuando(empresa, j.decidido_em))
      : tipo === 'cancelamento'
      ? modeloCancelamento(
          empresa,
          d,
          j.confirmacao === 'compareceu'
            ? `O colaborador compareceu normalmente — o aviso antecipado não se confirmou.${j.confirmacao_origem?.texto ? ` Confirmado ${j.confirmacao_origem.texto}.` : ''}`
            : `Ajuste de horário não validado pela liderança${j.motivo_recusa ? `: ${j.motivo_recusa}` : '.'}`,
          fmtQuando(empresa, j.email_oficial_em ?? j.previsto_enviado_em),
          j.confirmacao === 'compareceu' ? j.confirmado_por_desc ?? null : j.decidido_por_desc ?? null
        )
      : modeloRetificacao(
          empresa,
          d,
          [...mudancasHorario(j), ...(j.minutos !== null ? ([['Tempo fora da jornada', `${j.minutos} min`]] as [string, string][]) : [])],
          j.confirmado_por_desc ?? j.decidido_por_desc ?? null
        );
  await enviarEmail({ empresa, to: destino, cc, ...m });
  await auditar(db, { empresaId: empresa.id, ator: SISTEMA, acao: tipo === 'recusa' ? 'email.recusa_enviada' : tipo === 'cancelamento' ? 'email.cancelamento_enviado' : 'email.retificacao_enviada', entidade: 'justificativa', entidadeId: j.id, detalhes: { colaborador: j.colaborador_nome, data: j.data, tipo: j.tipo } });
}

/** Lembrete ao colaborador para confirmar o horário real (sai a qualquer hora: é para quem trabalha em turno) */
async function enviarLembretes(db: Db, empresa: Empresa, limite: number) {
  const agora = new Date().toISOString();
  const { data } = await db
    .from('justificativas')
    .select('*')
    .eq('empresa_id', empresa.id)
    .in('status', ['pendente', 'aprovado'])
    .eq('lembrete_enviado', false)
    .is('confirmacao', null)
    .lte('lembrete_em', agora)
    .limit(limite);
  for (const j of (data ?? []) as Just[]) {
    const { data: pego } = await db.from('justificativas').update({ lembrete_enviado: true }).eq('id', j.id).eq('lembrete_enviado', false).select('id').maybeSingle();
    if (!pego) continue;
    const { data: c } = await db.from('colaboradores').select('email, telefone').eq('id', j.colaborador_id).maybeSingle();
    const link = `${urlApp()}/e/${empresa.slug}`;
    const m = modeloLembreteConfirmacao(empresa, dadosLinhas(j), link);
    if (c?.email) await enviarEmail({ empresa, to: listaEmails(c.email), ...m }).catch((e) => console.error('lembrete', e));
    if (c?.telefone)
      await enviarWhatsapp(c.telefone, process.env.WHATSAPP_MODELO_LEMBRETE, [j.colaborador_nome.split(' ')[0], fmtData(j.data), link]).catch((e) => console.error('wa lembrete', e));
    await notificarColaborador(db, j.colaborador_id, { empresaId: empresa.id, tipo: 'lembrete', titulo: 'Confirme seu horário', corpo: `${fmtData(j.data)}: confirme como foi o dia para enviar ao RH.`, url: '/', justificativaId: j.id });
  }
}

/** Avisa a gestão que precisa confirmar (a qualquer hora: a liderança trabalha em turno) */
async function perguntarGestao(db: Db, empresa: Empresa, j: Just, escalado: boolean) {
  const setor = await carregarSetor(db, j.setor_id);
  const cargos = escalado
    ? cargosAcimaDe(j.solicitante_cargo, CARGOS_ESCALONAMENTO)
    : cargosAvisar(j, [...j.cargos_nivel1, ...(j.cargos_nivel2 ?? [])]);
  const dest = await gestoresQueCobrem(db, empresa.id, j.setor_id, j.turno_id, cargos, j.area_id);
  const link = `${urlApp()}/painel`;
  const pergunta = perguntaDoDia(j);
  const tipo = nomeOcorrencia(j.tipo, j.situacao);
  await avisarGestores(
    db,
    empresa,
    dest,
    modeloPerguntaGestao(empresa, dadosLinhas(j, setor?.nome), pergunta, link, escalado, j.declaracao ? descreverDeclaracao(j) : undefined),
    { titulo: escalado ? 'Sem resposta: confirme' : 'Confirme antes do RH', corpo: `${pergunta} (${tipo} · ${fmtData(j.data)})`, url: '/painel' },
    { modelo: process.env.WHATSAPP_MODELO_CONFIRMAR, params: [pergunta, tipo, fmtData(j.data), link] }
  );
  await notificarGestores(db, dest.map((d) => d.id), { empresaId: empresa.id, tipo: 'confirmar', titulo: escalado ? 'Sem resposta: confirme' : 'Confirme antes do RH', corpo: `${pergunta} (${tipo} · ${fmtData(j.data)})`, url: '/painel', justificativaId: j.id });
  await enviarTeams(
    setor?.teams_webhook_url || empresa.teams_webhook_url,
    `${escalado ? 'Sem resposta: ' : '❓ '}${pergunta}`,
    [
      ['Colaborador', `${j.colaborador_nome} (${j.colaborador_cracha})`],
      ['Setor / turno', `${setor?.nome ?? ''}${j.area_nome ? ` › ${j.area_nome}` : ''} · ${j.turno_nome}`],
      ['Aviso', `${tipo} · ${fmtData(j.data)}${j.hora_chegada ? ` · ${hm(j.hora_chegada)}` : j.hora_saida ? ` · ${hm(j.hora_saida)}` : ''}`],
      ['Motivo', j.categoria],
      ...(j.declaracao ? ([['Colaborador declarou', descreverDeclaracao(j)]] as [string, string][]) : []),
      ['O que fazer', 'Responder no painel (Pendentes › Confirmar para enviar ao RH). O e-mail só vai para o RH depois da confirmação.'],
    ],
    link
  ).catch((e) => console.error('teams pergunta', e));
  await auditar(db, {
    empresaId: empresa.id, ator: SISTEMA, acao: escalado ? 'justificativa.confirmacao_escalada' : 'justificativa.confirmacao_pedida', entidade: 'justificativa', entidadeId: j.id,
    detalhes: { resumo: `${escalado ? 'Sem resposta; confirmação subiu para coordenação/supervisão/gerência' : 'Gestão perguntada'}: "${pergunta}" (${tipo} de ${fmtData(j.data)})`, avisados: dest.length },
  });
}

function descreverDeclaracao(j: Just) {
  if (j.declaracao === 'compareceu') return `veio trabalhar${j.declaracao_origem?.texto ? ` (${j.declaracao_origem.texto})` : ''}`;
  if (j.declaracao === 'horario' && j.declaracao_horas)
    return `horário real ${Object.entries(j.declaracao_horas).map(([c, v]) => `${rotuloCampo(j.tipo, c as 'hora_chegada').toLowerCase()} ${v}`).join(', ')}${j.declaracao_origem?.texto ? ` (${j.declaracao_origem.texto})` : ''}`;
  return '';
}

async function enviarPerguntas(db: Db, empresa: Empresa, limite: number) {
  const agora = new Date().toISOString();
  const { data } = await db
    .from('justificativas')
    .select('*')
    .eq('empresa_id', empresa.id)
    .eq('status', 'aprovado')
    .is('confirmacao', null)
    .eq('pergunta_enviada', false)
    .lte('pergunta_em', agora)
    .limit(limite);
  for (const j of (data ?? []) as Just[]) {
    const { data: pego } = await db.from('justificativas').update({ pergunta_enviada: true }).eq('id', j.id).eq('pergunta_enviada', false).select('id').maybeSingle();
    if (pego) await perguntarGestao(db, empresa, j, false);
  }
  // Sem resposta além do prazo de escalonamento: sobe para o nível acima
  const limiteEsc = new Date(Date.now() - (empresa.escalonamento_horas ?? 24) * 3600000).toISOString();
  const { data: paradas } = await db
    .from('justificativas')
    .select('*')
    .eq('empresa_id', empresa.id)
    .eq('status', 'aprovado')
    .is('confirmacao', null)
    .eq('pergunta_enviada', true)
    .eq('pergunta_escalada', false)
    .lte('pergunta_em', limiteEsc)
    .limit(limite);
  for (const j of (paradas ?? []) as Just[]) {
    const { data: pego } = await db.from('justificativas').update({ pergunta_escalada: true }).eq('id', j.id).eq('pergunta_escalada', false).select('id').maybeSingle();
    if (pego) await perguntarGestao(db, empresa, j, true);
  }
}

/**
 * Fila de e-mails: lembretes (sempre) e, dentro do horário administrativo,
 * avisos PREVISTO, oficiais liberados, cancelamentos e retificações.
 * Retorna quantos e-mails para o RH saíram.
 */
export async function enviarEmailsAgendados(db: Db, empresa: Empresa, limite = 50) {
  if (bloqueioEscrita(empresa)) return 0; // piloto encerrado: nada novo sai
  await enviarLembretes(db, empresa, limite).catch((e) => console.error('lembretes', e));
  await enviarPerguntas(db, empresa, limite).catch((e) => console.error('perguntas', e));
  if (!emHorarioAdministrativo(empresa)) return 0;
  const agora = new Date().toISOString();
  let n = 0;

  // 1) PREVISTO (só se a ocorrência ainda não passou da janela)
  const { data: prev } = await db
    .from('justificativas')
    .select('*')
    .eq('empresa_id', empresa.id)
    .eq('status', 'aprovado')
    .eq('previsto_pendente', true)
    .limit(limite);
  for (const j of (prev ?? []) as Just[]) {
    const { data: pego } = await db.from('justificativas').update({ previsto_pendente: false }).eq('id', j.id).eq('previsto_pendente', true).select('id').maybeSingle();
    if (!pego || j.email_enviado || (j.email_liberar_em && j.email_liberar_em <= agora)) continue;
    try {
      await enviarPrevisto(db, empresa, j);
      n++;
    } catch (e) {
      console.error('previsto', j.id, e);
      await db.from('justificativas').update({ previsto_pendente: true }).eq('id', j.id);
    }
  }

  // 2) Oficiais liberados
  const { data } = await db
    .from('justificativas')
    .select('*')
    .eq('empresa_id', empresa.id)
    .eq('status', 'aprovado')
    .eq('email_agendado', true)
    .eq('email_enviado', false)
    .or(`email_liberar_em.is.null,email_liberar_em.lte.${agora}`)
    .order('decidido_em')
    .limit(limite);
  let oficiais = 0;
  const prontos = (data ?? []) as Just[];
  // trava uma justificativa antes de usar, para dois disparos simultâneos não mandarem em dobro
  const travar = async (j: Just) => {
    const { data: pego } = await db
      .from('justificativas')
      .update({ email_agendado: false })
      .eq('id', j.id)
      .eq('email_agendado', true)
      .eq('email_enviado', false)
      .select('*')
      .maybeSingle();
    return (pego as Just) || null;
  };

  if (empresa.email_agrupar && empresa.email_agrupar !== 'individual') {
    // agrupa por setor + turno + dia e manda um e-mail por grupo (um só = modelo normal)
    const grupos = new Map<string, Just[]>();
    for (const j of prontos) {
      const k = `${j.setor_id ?? ''}|${j.turno_id ?? ''}|${j.data}`;
      const g = grupos.get(k);
      if (g) g.push(j);
      else grupos.set(k, [j]);
    }
    for (const grupo of grupos.values()) {
      const travadas: Just[] = [];
      for (const j of grupo) {
        const p = await travar(j);
        if (p) travadas.push(p);
      }
      if (!travadas.length) continue;
      try {
        await enviarEmailFinalLote(db, empresa, travadas);
        n += travadas.length;
        oficiais += travadas.length;
      } catch (e) {
        console.error('email lote', e);
        for (const j of travadas) await db.from('justificativas').update({ email_agendado: true }).eq('id', j.id);
      }
    }
  } else {
    for (const j of prontos) {
      const pego = await travar(j);
      if (!pego) continue;
      try {
        await enviarEmailFinal(db, empresa, pego);
        n++;
        oficiais++;
      } catch (e) {
        console.error('email agendado', j.id, e);
        await db.from('justificativas').update({ email_agendado: true }).eq('id', j.id);
      }
    }
  }

  // 3) Cancelamentos e retificações
  const { data: extras } = await db
    .from('justificativas')
    .select('*')
    .eq('empresa_id', empresa.id)
    .not('email_extra_pendente', 'is', null)
    .limit(limite);
  for (const j of (extras ?? []) as Just[]) {
    const tipo = j.email_extra_pendente!;
    const { data: pego } = await db.from('justificativas').update({ email_extra_pendente: null }).eq('id', j.id).eq('email_extra_pendente', tipo).select('id').maybeSingle();
    if (!pego) continue;
    try {
      await enviarExtra(db, empresa, j, tipo);
      n++;
    } catch (e) {
      console.error('email extra', j.id, e);
      await db.from('justificativas').update({ email_extra_pendente: tipo }).eq('id', j.id);
    }
  }
  if (oficiais) await auditar(db, { empresaId: empresa.id, ator: SISTEMA, acao: 'email.agendados_enviados', detalhes: { quantidade: oficiais } });
  return n;
}

/**
 * Aviso antecipado aprovado: nada vai para o RH ainda.
 * No dia (horário previsto + janela), a gestão é perguntada; o oficial só sai depois da confirmação.
 */
async function agendarAntecipada(db: Db, empresa: Empresa, j: Just): Promise<string | null> {
  const confirmado = !!j.confirmacao && j.confirmacao !== 'nao_confirmada';
  if (confirmado) {
    // já confirmado enquanto aguardava aprovação: segue como uma justificativa comum
    await db.from('justificativas').update({ email_agendado: true, email_liberar_em: new Date().toISOString() }).eq('id', j.id);
    await enviarEmailsAgendados(db, empresa, 20);
    return emHorarioAdministrativo(empresa) ? null : `Aprovada. Como está fora do horário administrativo, o e-mail para o RH sai ${proximoExpediente(empresa)}.`;
  }
  const { data: t } = await db.from('turnos').select('inicio, fim').eq('id', j.turno_id).maybeSingle();
  const agora = Date.now();
  let ev = instanteNoFuso(j.data, horaDoEvento(j, t?.inicio), empresa.fuso).getTime();
  let pergunta: number;
  if (j.horario_a_informar) {
    // Horário a informar: lembrete ao colaborador 1 h depois do início do turno; a gestão só é perguntada no fim do turno
    const ini = instanteNoFuso(j.data, hm(t?.inicio) || '00:00', empresa.fuso).getTime();
    let fim = instanteNoFuso(j.data, hm(t?.fim) || '23:59', empresa.fuso).getTime();
    if (fim <= ini) fim += 86400000; // turno que atravessa a meia-noite
    ev = ini + 3600000;
    pergunta = j.declaracao ? agora : Math.max(agora, fim);
  } else {
    // o colaborador já declarou algo (antes da aprovação)? pergunta à gestão agora
    pergunta = j.declaracao ? agora : Math.max(agora, ev + (empresa.janela_confirmacao_min ?? 30) * 60000);
  }
  const previsto = empresa.email_previsto === true && ev > agora;
  await db
    .from('justificativas')
    .update({
      email_agendado: false,
      email_liberar_em: null,
      previsto_pendente: previsto,
      lembrete_em: new Date(ev).toISOString(),
      pergunta_em: new Date(pergunta).toISOString(),
      pergunta_enviada: false,
      pergunta_escalada: false,
    })
    .eq('id', j.id);
  await enviarEmailsAgendados(db, empresa, 20);
  const quando = dataHoraNoFuso(empresa.fuso, new Date(pergunta));
  if (j.horario_a_informar)
    return `Aprovada. O e-mail para o RH espera o horário real: o colaborador informa ao chegar (vale sozinho se for de dentro da unidade). Se não informar, a gestão é perguntada em ${quando}.`;
  return `Aprovada. Nada vai para o RH ainda: a partir de ${quando}, a gestão da área confirma se aconteceu (Teams, e-mail e aqui em Pendentes) e só então o e-mail oficial é enviado.`;
}

/** Aviso no Teams do setor (ou da empresa) quando a justificativa é decidida */
async function avisarTeamsDecisao(db: Db, empresa: Empresa, j: Just, decisao: 'aprovado' | 'recusado', quem: string) {
  const setor = await carregarSetor(db, j.setor_id);
  const url = setor?.teams_webhook_url || empresa.teams_webhook_url;
  if (!url) return;
  const tipo = nomeOcorrencia(j.tipo, j.situacao);
  const fatos: [string, string][] = [
    ['Colaborador', `${j.colaborador_nome} (${j.colaborador_cracha})`],
    ['Setor / turno', `${setor?.nome ?? ''}${j.area_nome ? ` › ${j.area_nome}` : ''} · ${j.turno_nome}`],
    ['Ocorrência', tipo],
    ['Data', fmtData(j.data)],
    ['Motivo', j.categoria],
    [decisao === 'aprovado' ? 'Aprovada por' : 'Recusada por', quem],
  ];
  if (decisao === 'recusado' && j.motivo_recusa) fatos.push(['Motivo da recusa', j.motivo_recusa]);
  await enviarTeams(url, decisao === 'aprovado' ? '✅ Justificativa aprovada' : '❌ Justificativa recusada', fatos, `${urlApp()}/painel`);
}

async function evento(db: Db, j: Just, nome: string) {
  const setor = await carregarSetor(db, j.setor_id);
  const { data: c } = await db.from('colaboradores').select('matricula').eq('id', j.colaborador_id).maybeSingle();
  await dispararEvento(
    db,
    j.empresa_id,
    nome,
    justificativaParaIntegracao(j as unknown as Record<string, unknown>, {
      setor: setor?.nome,
      matricula: c?.matricula,
      motivoSensivel: j.motivo_sensivel,
    })
  ).catch((e) => console.error('webhook', e));
}

// ------------------------------------------------------------------
// Criar (colaborador, pelo celular ou quiosque)
// ------------------------------------------------------------------
export async function criarJustificativa(
  db: Db,
  ctx: ColabCtx,
  body: Record<string, unknown>,
  req: Request
): Promise<Just> {
  const { colab, empresa } = ctx;
  const bl = bloqueioEscrita(empresa);
  if (bl) throw new ErroNegocio(bl, 423);
  const tipo = String(body.tipo ?? '');
  const data = String(body.data ?? '');
  const categoria = String(body.categoria ?? '').trim();
  const motivo = String(body.motivo ?? '').trim().slice(0, 1000);
  const info = tipoInfo(tipo);

  if (!info) throw new ErroNegocio('Escolha o tipo de ocorrência.');
  if (!RE_DATA.test(data)) throw new ErroNegocio('Data inválida.');

  const { data: mot } = await db
    .from('motivos')
    .select('nome, sensivel, exige_anexo')
    .eq('empresa_id', empresa.id)
    .eq('nome', categoria)
    .eq('ativo', true)
    .maybeSingle();
  if (!mot) throw new ErroNegocio('Escolha o motivo.');
  if (/^outro/i.test(mot.nome) && motivo.length < 3) throw new ErroNegocio('Descreva o motivo.');

  // "O que aconteceu com a batida?" (a opção escolhida). Versões antigas do app mandam só o tipo.
  const situacao = body.situacao ? String(body.situacao).slice(0, 40) : null;
  const opcao = opcaoInfo(situacao);
  if (situacao && (!opcao || opcao.tipo !== tipo)) throw new ErroNegocio('Escolha o que aconteceu.');
  if (!situacao && (tipo === 'esquecimento' || tipo === 'saida_tardia')) throw new ErroNegocio('Escolha o que aconteceu.');
  const campos = camposDe(tipo, situacao);
  const turnoRef = colab.turnos
    ? { nome: colab.turnos.nome, inicio: colab.turnos.inicio, fim: colab.turnos.fim, intervalo_min: colab.turnos.intervalo_min, intervalo_inicio: colab.turnos.intervalo_inicio ?? null }
    : null;

  const horas: Record<'hora_chegada' | 'hora_saida' | 'hora_retorno' | 'hora_fim', string | null> = {
    hora_chegada: null,
    hora_saida: null,
    hora_retorno: null,
    hora_fim: null,
  };
  // Atraso sem saber a hora: o horário real é informado depois (ao chegar)
  const aInformar = tipo === 'chegada_atrasada' && body.hora_a_informar === true;
  // Esquecimento sem lembrar o horário: vai o horário do turno e a liderança confirma na aprovação
  const naoLembra = tipo === 'esquecimento' && body.horario_nao_lembra === true;
  if (naoLembra) {
    const doTurno = turnoRef ? horariosDoTurno(turnoRef) : {};
    for (const c of campos) horas[c] = doTurno[c] ?? null;
  } else {
    for (const c of campos) {
      if (aInformar) continue;
      const v = String(body[c] ?? '');
      if (!RE_HORA.test(v)) throw new ErroNegocio('Preencha o(s) horário(s).');
      horas[c] = v;
    }
  }
  if (aInformar) {
    const hojeF = agoraNoFuso(empresa.fuso).data;
    const d = diffDias(hojeF, data);
    if (d < 0) throw new ErroNegocio('Para um atraso que já aconteceu, informe o horário em que chegou.');
    if (d > 1) throw new ErroNegocio('"Ainda não sei o horário" vale para hoje ou amanhã. Para outras datas, informe o horário previsto.');
  }
  if (tipo === 'esquecimento' && diffDias(agoraNoFuso(empresa.fuso).data, data) > 0)
    throw new ErroNegocio('Esquecimento de marcação é só para dias que já passaram (ou hoje).');
  if ((tipo === 'intervalo' || tipo === 'saida_expediente' || situacao === 'esq_intervalo') && horas.hora_saida && horas.hora_retorno === horas.hora_saida)
    throw new ErroNegocio('O retorno precisa ser diferente da saída.');

  // Antecipado x retroativo, e prazo
  const agora = agoraNoFuso(empresa.fuso);
  const horaEvento =
    tipo === 'esquecimento'
      ? horas.hora_chegada ?? horas.hora_saida ?? horas.hora_retorno ?? horas.hora_fim ?? '00:00'
      : horas.hora_saida ?? horas.hora_chegada ?? (colab.turnos?.inicio ? colab.turnos.inicio.slice(0, 5) : '00:00');
  const passou = diffMin(data, horaEvento, agora.data, agora.hora); // >0 = já aconteceu
  if (tipo === 'esquecimento' && passou < 0 && !naoLembra) throw new ErroNegocio('Esse horário ainda não chegou. Confira a data e o horário.');
  const modalidade = tipo !== 'esquecimento' && (passou < 0 || aInformar) ? 'antecipada' : 'retroativa';
  if (modalidade === 'antecipada' && -passou > 60 * 24 * 60)
    throw new ErroNegocio('Pedidos antecipados podem ser feitos com até 60 dias de antecedência.');
  if (!aInformar && modalidade === 'retroativa' && passou > empresa.prazo_retroativo_horas * 60)
    throw new ErroNegocio(
      `O prazo para justificar é de ${empresa.prazo_retroativo_horas} horas depois da ocorrência. Procure sua liderança.`
    );

  // Duplicidade: mesma data e tipo ainda ativa
  const { count: dup } = await db
    .from('justificativas')
    .select('id', { count: 'exact', head: true })
    .eq('colaborador_id', colab.id)
    .eq('data', data)
    .eq('tipo', tipo)
    .eq(tipo === 'esquecimento' ? 'situacao' : 'tipo', tipo === 'esquecimento' ? situacao : tipo)
    .in('status', ['pendente', 'aprovado']);
  if ((dup ?? 0) > 0) throw new ErroNegocio('Você já tem uma justificativa deste tipo para esta data.');

  // Horário que não combina com o turno (ex.: turno B e "chegada atrasada" às 07:50): avisa e sugere o tipo certo
  const incoerencia = turnoRef && !aInformar && !naoLembra ? coerenciaTurno(tipo, horas, turnoRef, situacao) : null;
  if (incoerencia && body.confirmar_fora_turno !== true)
    throw new ErroNegocio(incoerencia.mensagem, 422, {
      fora_turno: true,
      marca_fora_do_turno: incoerencia.foraDoTurno,
      sugestoes: incoerencia.sugestoes,
    });
  const foraDoTurno = !!incoerencia?.foraDoTurno;

  const minutos = colab.turnos ? calcularMinutos(tipo, horas, colab.turnos, situacao) : null;

  // Regra de aprovação: a mais específica vence
  const { data: regras } = await db
    .from('regras_aprovacao')
    .select('id, setor_id, tipo, acima_minutos, cargos_nivel1, cargos_nivel2')
    .eq('empresa_id', empresa.id)
    .eq('ativo', true);
  const candidatas = (regras ?? []).filter(
    (r) =>
      (!r.setor_id || r.setor_id === colab.setor_id) &&
      (!r.tipo || r.tipo === tipo) &&
      (r.acima_minutos === null || (minutos !== null && minutos > r.acima_minutos))
  );
  const peso = (r: (typeof candidatas)[number]) =>
    (r.setor_id ? 4 : 0) + (r.tipo ? 2 : 0) + (r.acima_minutos !== null ? 1 : 0);
  candidatas.sort((a, b) => peso(b) - peso(a) || (b.acima_minutos ?? -1) - (a.acima_minutos ?? -1));
  const regra = candidatas[0];
  // Quem registra também é gestor? (líder/analista…) → só cargos acima dele aprovam
  const { data: comoGestor } = await db
    .from('gestores')
    .select('cargo')
    .eq('empresa_id', empresa.id)
    .eq('cracha', colab.cracha)
    .eq('ativo', true)
    .maybeSingle();
  // O analista aprova a própria justificativa: por isso a dele entra como solicitação comum
  // (visível e aprovável por ele mesmo). Os demais cargos continuam subindo a escada normalmente.
  const solicitanteCargo =
    comoGestor && comoGestor.cargo !== 'analista' && nivelDoCargo(comoGestor.cargo) > 0 && nivelDoCargo(comoGestor.cargo) < 9
      ? comoGestor.cargo
      : null;

  // Colaborador: segue a regra de aprovação. Alguém da gestão: segue a escada (só cargos acima dele, 1 etapa).
  let cargos1: string[] = solicitanteCargo
    ? cargosAcimaDe(solicitanteCargo, ESCADA)
    : regra?.cargos_nivel1?.length ? regra.cargos_nivel1 : CARGOS_APROVAM;
  let cargos2: string[] | null = !solicitanteCargo && regra?.cargos_nivel2?.length ? regra.cargos_nivel2 : null;
  // Ninguém acima cobre esta área (ex.: não há gerente cadastrado)? RH e administração decidem, para não ficar parado.
  if (solicitanteCargo) {
    const acima = await gestoresQueCobrem(db, empresa.id, colab.setor_id, colab.turno_id, cargos1, colab.area_id);
    if (!acima.length) cargos1 = [...new Set([...cargos1, ...CARGOS_ADMIN])];
  }
  if (cargos2 && !cargos2.length) cargos2 = null;

  const { data: nova, error } = await db
    .from('justificativas')
    .insert({
      empresa_id: empresa.id,
      colaborador_id: colab.id,
      setor_id: colab.setor_id,
      area_id: colab.area_id,
      area_nome: colab.areas?.nome ?? null,
      solicitante_cargo: solicitanteCargo,
      solicitante_nivel: nivelDoCargo(solicitanteCargo),
      turno_id: colab.turno_id,
      turno_nome: colab.turnos?.nome ?? '',
      colaborador_nome: colab.nome,
      colaborador_cracha: colab.cracha,
      data,
      tipo,
      ...horas,
      minutos,
      categoria: mot.nome,
      motivo,
      motivo_sensivel: mot.sensivel,
      exige_anexo: mot.exige_anexo,
      modalidade,
      horario_a_informar: aInformar,
      situacao,
      horario_estimado: naoLembra,
      fora_do_turno: foraDoTurno,
      canal: ctx.quiosque ? 'quiosque' : 'web',
      niveis_exigidos: cargos2 ? 2 : 1,
      cargos_nivel1: cargos1,
      cargos_nivel2: cargos2,
      regra_id: regra?.id ?? null,
    })
    .select('*')
    .single();
  if (error || !nova) {
    console.error(error);
    throw new ErroNegocio('Não foi possível salvar. Tente de novo.', 500);
  }
  const j = nova as Just;

  const ator: Ator = { tipo: 'colaborador', id: colab.id, nome: colab.nome };
  await auditar(db, { empresaId: empresa.id, ator, acao: 'justificativa.criada', entidade: 'justificativa', entidadeId: j.id, detalhes: { tipo, situacao, data, canal: j.canal, ...(incoerencia ? { [foraDoTurno ? 'fora_do_turno' : 'aviso_confirmado']: incoerencia.mensagem } : {}), ...(naoLembra ? { horario_estimado: true } : {}) }, req });

  // Efeitos: avisos, integrações e recorrência — não bloqueiam a resposta por erro
  try {
    await avisarPendente(db, empresa, j);
  } catch (e) {
    console.error('avisar pendente', e);
  }
  await enviarPushColab(db, [j.colaborador_id], { titulo: 'Justificativa registrada', corpo: 'Enviada para aprovação da liderança.', url: '/' }).catch((e) => console.error('push colab', e));
  await notificarColaborador(db, j.colaborador_id, { empresaId: empresa.id, tipo: 'registrada', titulo: 'Justificativa registrada', corpo: 'Enviada para aprovação da liderança.', url: '/', justificativaId: j.id });
  await evento(db, j, 'justificativa.criada');
  await checarRecorrencia(db, empresa, j).catch((e) => console.error('recorrência', e));
  return j;
}

async function checarRecorrencia(db: Db, empresa: Empresa, j: Just) {
  const desde = new Date(Date.now() - empresa.recorrencia_dias * 86400000).toISOString().slice(0, 10);
  const { count } = await db
    .from('justificativas')
    .select('id', { count: 'exact', head: true })
    .eq('colaborador_id', j.colaborador_id)
    .gte('data', desde)
    .in('status', ['pendente', 'aprovado']);
  const n = count ?? 0;
  if (n < empresa.recorrencia_qtd) return;
  await db.from('justificativas').update({ recorrente: true }).eq('id', j.id);
  // No máximo um alerta por pessoa dentro da janela (evita e-mails repetidos)
  const { count: jaAvisado } = await db
    .from('auditoria')
    .select('id', { count: 'exact', head: true })
    .eq('empresa_id', empresa.id)
    .eq('acao', 'alerta.recorrencia')
    .eq('entidade_id', j.colaborador_id)
    .gte('criado_em', new Date(Date.now() - empresa.recorrencia_dias * 86400000).toISOString());
  if ((jaAvisado ?? 0) > 0) return;
  const dest = await gestoresQueCobrem(db, empresa.id, j.setor_id, j.turno_id, cargosAvisar(j, CARGOS_APROVAM), j.area_id);
  const link = `${urlApp()}/painel?aba=alertas`;
  await avisarGestores(
    db,
    empresa,
    dest,
    modeloRecorrencia(empresa, j.colaborador_nome, j.colaborador_cracha, n, empresa.recorrencia_dias, link),
    { titulo: 'Alerta de recorrência', corpo: `${j.colaborador_nome}: ${n} ocorrências em ${empresa.recorrencia_dias} dias`, url: '/painel?aba=alertas' },
    { modelo: process.env.WHATSAPP_MODELO_RECORRENCIA, params: [j.colaborador_nome, String(n), String(empresa.recorrencia_dias)] }
  );
  await auditar(db, { empresaId: empresa.id, ator: SISTEMA, acao: 'alerta.recorrencia', entidade: 'colaborador', entidadeId: j.colaborador_id, detalhes: { qtd: n } });
}

/** "Mariolan Rodrigues · Líder · Biodiesel › Produção · Turno A" (a parte da área de atuação que cobre esta justificativa) */
async function descreverDecisor(db: Db, ctx: GestorCtx, atuando: GestorCtx['pessoas'][number], j: Just) {
  const cargo = CARGOS[atuando.cargo] ?? atuando.cargo;
  const partes = [ctx.nome, cargo];
  const esc = atuando.escopos.find((e) => e.setor_id === j.setor_id && (!e.area_id || !j.area_id || e.area_id === j.area_id) && (!e.turno_id || e.turno_id === j.turno_id));
  if (esc) {
    // Líder: mostra a área e o turno em que aprovou (mesmo que cubra o setor inteiro)
    const lider = atuando.cargo === 'lider';
    const areaId = esc.area_id ?? (lider ? j.area_id : null);
    const turnoId = esc.turno_id ?? (lider ? j.turno_id : null);
    const [{ data: s }, { data: a }, { data: t }] = await Promise.all([
      db.from('setores').select('nome').eq('id', esc.setor_id).maybeSingle(),
      areaId ? db.from('areas').select('nome').eq('id', areaId).maybeSingle() : Promise.resolve({ data: null }),
      turnoId ? db.from('turnos').select('nome').eq('id', turnoId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    let onde = s?.nome ?? '';
    if (a?.nome) onde += ` › ${a.nome}`;
    if (t?.nome) onde += /turno/i.test(t.nome) ? ` · ${t.nome}` : ` · Turno ${t.nome}`;
    if (onde) partes.push(onde);
  } else if (atuando.amplo) {
    partes.push('empresa inteira');
  }
  let txt = partes.join(' · ');
  if (atuando.delegado) txt += ` (substituindo ${atuando.nome})`;
  return txt;
}

// ------------------------------------------------------------------
// Decidir (gestor)
// ------------------------------------------------------------------
export async function decidir(
  db: Db,
  ctx: GestorCtx,
  id: string,
  acao: 'aprovar' | 'recusar',
  comentario: string,
  req: Request,
  horasConfirmadas?: Record<string, unknown> | null,
  obsInterna?: string,
  opts: { adiarEmailOficial?: boolean } = {}
) {
  const { data } = await db.from('justificativas').select('*').eq('id', id).eq('empresa_id', ctx.empresa.id).maybeSingle();
  const bl = bloqueioEscrita(ctx.empresa);
  if (bl) throw new ErroNegocio(bl, 423);
  const j = data as Just | null;
  if (!j) throw new ErroNegocio('Justificativa não encontrada.', 404);
  if (ctx.cracha && ctx.cracha === j.colaborador_cracha && ctx.cargo !== 'analista') throw new ErroNegocio('Você não pode decidir a sua própria justificativa.', 403);
  if (!podeVer(ctx, j.setor_id, j.turno_id, j.area_id, j.solicitante_nivel ?? 0, j.colaborador_cracha)) throw new ErroNegocio('Esta justificativa não é da sua área.', 403);
  if (j.status !== 'pendente') throw new ErroNegocio('Esta justificativa já foi decidida.', 409);

  const permitidos = cargosAcimaDe(j.solicitante_cargo, cargosDaEtapa(j));
  const cobrem = ctx.pessoas.filter((p) => pessoaCobre(p, j.setor_id, j.turno_id, j.area_id) && permitidos.includes(p.cargo));
  const atuando = cobrem.find((p) => !p.delegado) ?? cobrem[0];
  if (!atuando) throw new ErroNegocio('Seu cargo não aprova esta etapa.', 403);

  if (j.nivel_atual === 2) {
    const { data: ant } = await db.from('aprovacoes').select('gestor_id, em_nome_de').eq('justificativa_id', j.id).eq('nivel', 1);
    if ((ant ?? []).some((a) => a.gestor_id === ctx.id || a.em_nome_de === atuando.gestor_id))
      throw new ErroNegocio('Quem aprovou a 1ª etapa não pode aprovar a 2ª.', 403);
  }
  if (acao === 'recusar' && comentario.trim().length < 5)
    throw new ErroNegocio('Escreva o motivo da recusa (o colaborador vai receber).');

  // "Aprovado por": nome · cargo · onde atua (setor › área · turno), como era no momento da decisão
  const quem = await descreverDecisor(db, ctx, atuando, j);

  // "Não lembro o horário": quem aprova confirma (ou corrige) o horário antes
  let ajusteEstimado: Record<string, unknown> = {};
  let resumoEstimado: string | null = null;
  if (acao === 'aprovar' && j.horario_estimado && !j.horario_confirmado_em) {
    const campos = camposDe(j.tipo, j.situacao);
    if (!horasConfirmadas) throw new ErroNegocio('O colaborador não lembrava o horário: confirme ou corrija o horário antes de aprovar (abra o pedido).', 409);
    const novas: Record<string, string> = {};
    for (const c of campos) {
      const v = String(horasConfirmadas[c] ?? '');
      if (!RE_HORA.test(v)) throw new ErroNegocio('Preencha o horário de cada batida.');
      novas[c] = v;
    }
    if (novas.hora_saida && novas.hora_saida === novas.hora_retorno) throw new ErroNegocio('A volta precisa ser diferente da saída.');
    const antes = campos.map((c) => hm(j[c as 'hora_chegada'])).join(' / ');
    const depois = campos.map((c) => novas[c]).join(' / ');
    const nomeCurto = `${ctx.nome}${atuando.cargo ? ` (${CARGOS[atuando.cargo] ?? atuando.cargo})` : ''}`;
    ajusteEstimado = { ...novas, horario_confirmado_por: nomeCurto, horario_confirmado_em: new Date().toISOString() };
    resumoEstimado = antes === depois ? `horário do turno confirmado: ${depois}` : `horário corrigido de ${antes || 'sem horário'} para ${depois}`;
  }

  const agoraIso = new Date().toISOString();
  const final = acao === 'recusar' || j.nivel_atual >= j.niveis_exigidos;
  const obs = (obsInterna ?? '').trim().slice(0, 1000) || null;
  const mudanca =
    acao === 'recusar'
      ? { status: 'recusado', motivo_recusa: comentario.trim(), recusa_obs_interna: obs, decidido_por: ctx.id, decidido_por_desc: quem, decidido_em: agoraIso }
      : final
        ? { status: 'aprovado', decidido_por: ctx.id, decidido_por_desc: quem, decidido_em: agoraIso, ...ajusteEstimado }
        : { nivel_atual: j.nivel_atual + 1, escalado_em: null, ...ajusteEstimado };

  const { data: atual } = await db
    .from('justificativas')
    .update(mudanca)
    .eq('id', j.id)
    .eq('status', 'pendente')
    .eq('nivel_atual', j.nivel_atual)
    .select('*')
    .maybeSingle();
  if (!atual) throw new ErroNegocio('Outro gestor decidiu esta justificativa agora há pouco.', 409);
  const nova = atual as Just;

  await db.from('aprovacoes').insert({
    empresa_id: ctx.empresa.id,
    justificativa_id: j.id,
    gestor_id: ctx.id,
    em_nome_de: atuando.delegado ? atuando.gestor_id : null,
    nivel: j.nivel_atual,
    decisao: acao === 'recusar' ? 'recusado' : 'aprovado',
    comentario: comentario.trim() || null,
    gestor_desc: quem,
  });
  await auditar(db, {
    empresaId: ctx.empresa.id,
    ator: { tipo: 'gestor', id: ctx.id, nome: ctx.nome },
    acao: acao === 'recusar' ? 'justificativa.recusada' : final ? 'justificativa.aprovada' : 'justificativa.etapa_aprovada',
    entidade: 'justificativa',
    entidadeId: j.id,
    detalhes: { nivel: j.nivel_atual, decidido_por: quem, colaborador: j.colaborador_nome, cracha: j.colaborador_cracha, data: j.data, tipo: j.tipo, em_nome_de: atuando.delegado ? atuando.nome : null, motivo_recusa: acao === 'recusar' ? comentario.trim() : undefined, obs_interna: acao === 'recusar' && obs ? obs : undefined, horario_estimado: resumoEstimado ?? undefined },
    req,
  });

  let aviso: string | null = null;
  if (acao === 'recusar') {
    // O DP recebe a recusa formalizada (ou, se já tinha recebido algo, o aviso para desconsiderar)
    const jaFoi = nova.email_enviado || !!nova.previsto_enviado_em;
    const aoDp = ctx.empresa.recusa_ao_dp !== false;
    const extra = jaFoi ? 'cancelamento' : aoDp ? 'recusa' : null;
    await db
      .from('justificativas')
      .update({ email_agendado: false, previsto_pendente: false, email_extra_pendente: extra, ajuste_horario: false })
      .eq('id', nova.id);
    if (extra) {
      await enviarEmailsAgendados(db, ctx.empresa, 20).catch((e) => console.error('agendados', e));
      if (!emHorarioAdministrativo(ctx.empresa))
        aviso = `Recusada. ${j.colaborador_nome} será avisado(a) agora; o e-mail ao DP sai ${proximoExpediente(ctx.empresa)} (horário administrativo).`;
    }
    await avisarColaborador(db, ctx.empresa, nova, 'recusado').catch((e) => console.error(e));
    await avisarTeamsDecisao(db, ctx.empresa, nova, 'recusado', ctx.nome).catch((e) => console.error('teams', e));
    await evento(db, nova, 'justificativa.recusada');
  } else if (!final) {
    await avisarPendente(db, ctx.empresa, nova).catch((e) => console.error(e));
  } else {
    try {
      if (nova.ajuste_horario) {
        // Ajuste de horário revalidado: se o oficial já saiu, vai uma retificação; senão, o oficial já com o horário real
        const mud = nova.email_enviado
          ? { ajuste_horario: false, email_extra_pendente: 'retificacao' }
          : { ajuste_horario: false, email_agendado: true, email_liberar_em: new Date().toISOString() };
        await db.from('justificativas').update(mud).eq('id', nova.id);
        await enviarEmailsAgendados(db, ctx.empresa, 20);
        if (!emHorarioAdministrativo(ctx.empresa))
          aviso = `Ajuste aprovado. O e-mail ${nova.email_enviado ? 'de retificação ' : ''}para o RH sai ${proximoExpediente(ctx.empresa)}.`;
      } else if (nova.modalidade === 'antecipada') {
        aviso = await agendarAntecipada(db, ctx.empresa, nova);
      } else if (opts.adiarEmailOficial) {
        // modo "ao aprovar em lote": segura para a rota juntar as aprovadas agora num e-mail só
        await db.from('justificativas').update({ email_agendado: true, email_liberar_em: new Date().toISOString() }).eq('id', nova.id);
      } else {
        const r = await enviarOuAgendarEmailFinal(db, ctx.empresa, nova);
        if (r.agendado) aviso = `Aprovada. Como está fora do horário administrativo, o e-mail para o RH sai ${r.quando}.`;
      }
    } catch (e) {
      console.error('email final', e);
      aviso = `Aprovado, mas o e-mail para o RH falhou: ${explicarErroEmail(e)} Depois de resolver, use "Reenviar e-mail" no histórico.`;
    }
    await avisarColaborador(db, ctx.empresa, nova, 'aprovado').catch((e) => console.error(e));
    await avisarTeamsDecisao(db, ctx.empresa, nova, 'aprovado', ctx.nome).catch((e) => console.error('teams', e));
    // aproveita: se há e-mails agendados e já é horário administrativo, envia agora
    await enviarEmailsAgendados(db, ctx.empresa, 20).catch((e) => console.error('agendados', e));
    await evento(db, nova, 'justificativa.aprovada');
  }
  return { status: nova.status, nivel: nova.nivel_atual, final, aviso };
}

// ------------------------------------------------------------------
// Cancelar (o próprio colaborador, enquanto pendente)
// ------------------------------------------------------------------
export async function cancelar(db: Db, ctx: ColabCtx, id: string, req: Request) {
  const bl = bloqueioEscrita(ctx.empresa);
  if (bl) throw new ErroNegocio(bl, 423);
  const { data } = await db
    .from('justificativas')
    .update({ status: 'cancelado', decidido_em: new Date().toISOString() })
    .eq('id', id)
    .eq('colaborador_id', ctx.colab.id)
    .eq('status', 'pendente')
    .eq('ajuste_horario', false)
    .select('*')
    .maybeSingle();
  if (!data) throw new ErroNegocio('Só dá para cancelar enquanto está aguardando (ajuste de horário fica com a liderança).', 409);
  await auditar(db, { empresaId: ctx.empresa.id, ator: { tipo: 'colaborador', id: ctx.colab.id, nome: ctx.colab.nome }, acao: 'justificativa.cancelada', entidade: 'justificativa', entidadeId: id, req });
  await evento(db, data as Just, 'justificativa.cancelada');
}

// ------------------------------------------------------------------
// Confirmar como foi o dia de um aviso antecipado
//   · "compareceu": veio trabalhar (cancela o aviso)
//   · "horario": horário real (dentro da tolerância segue; acima, volta para a liderança)
// Registra de onde: quiosque cadastrado, dentro da unidade (GPS) ou rede da empresa.
// ------------------------------------------------------------------
export class ErroForaDaUnidade extends ErroNegocio {
  constructor(msg: string) {
    super(msg, 428);
  }
}

export async function confirmarOcorrencia(
  db: Db,
  empresa: Empresa,
  id: string,
  quem: { colab?: ColabCtx; gestor?: GestorCtx },
  body: Record<string, unknown>,
  req: Request
) {
  const { data } = await db.from('justificativas').select('*').eq('id', id).eq('empresa_id', empresa.id).maybeSingle();
  const j = data as Just | null;
  if (!j) throw new ErroNegocio('Justificativa não encontrada.', 404);
  const bl = bloqueioEscrita(empresa);
  if (bl) throw new ErroNegocio(bl, 423);

  let desc: string;
  let ator: Ator;
  if (quem.colab) {
    if (j.colaborador_id !== quem.colab.colab.id) throw new ErroNegocio('Justificativa não encontrada.', 404);
    desc = `${j.colaborador_nome} (o próprio colaborador)`;
    ator = { tipo: 'colaborador', id: quem.colab.colab.id, nome: quem.colab.colab.nome };
  } else if (quem.gestor) {
    const ctx = quem.gestor;
    if (ctx.cracha && ctx.cracha === j.colaborador_cracha && ctx.cargo !== 'analista') throw new ErroNegocio('Você não pode confirmar a sua própria justificativa.', 403);
    if (!podeVer(ctx, j.setor_id, j.turno_id, j.area_id, j.solicitante_nivel ?? 0, j.colaborador_cracha)) throw new ErroNegocio('Esta justificativa não é da sua área.', 403);
    const cobrem = ctx.pessoas.filter((p) => pessoaCobre(p, j.setor_id, j.turno_id, j.area_id));
    const p = cobrem.find((x) => !x.delegado) ?? cobrem[0];
    if (!p) throw new ErroNegocio('Esta justificativa não é da sua área.', 403);
    desc = await descreverDecisor(db, ctx, p, j);
    ator = { tipo: 'gestor', id: ctx.id, nome: ctx.nome };
  } else throw new ErroNegocio('Faça login.', 401);

  if (j.modalidade !== 'antecipada') throw new ErroNegocio('Só avisos antecipados precisam de confirmação.');
  if (!['pendente', 'aprovado'].includes(j.status)) throw new ErroNegocio('Esta justificativa não está mais ativa.', 409);
  if (j.confirmacao && j.confirmacao !== 'nao_confirmada') throw new ErroNegocio('Esta justificativa já foi confirmada.', 409);
  const agora = agoraNoFuso(empresa.fuso);
  const dias = diffDias(j.data, agora.data);
  if (dias < 0) throw new ErroNegocio(`Só dá para confirmar a partir do dia ${fmtData(j.data)}.`);
  if (dias > (quem.colab ? 1 : 30)) throw new ErroNegocio('O prazo para confirmar terminou. Procure sua liderança.');

  const acao = body.acao === 'compareceu' ? 'compareceu' : body.acao === 'horario' ? 'horario' : body.acao === 'ocorreu' ? 'ocorreu' : null;
  if (!acao) throw new ErroNegocio('Ação inválida.');
  // Colaborador: "confirmo a falta" vale (é contra o interesse dele); em atrasos e saídas ele informa o horário real
  if (acao === 'ocorreu' && quem.colab && j.tipo !== 'falta') throw new ErroNegocio('Informe o horário real; sua liderança confirma.', 403);
  if (acao === 'ocorreu' && j.status !== 'aprovado') throw new ErroNegocio('Aguarde a aprovação da liderança antes de confirmar.', 409);
  if (acao === 'horario' && j.tipo === 'falta') throw new ErroNegocio('Para falta, use "Vim trabalhar" se a pessoa compareceu.');
  const aInformar = !!j.horario_a_informar && !j.hora_chegada;
  if (acao === 'ocorreu' && aInformar) throw new ErroNegocio('O horário ainda não foi informado. Use "Informar horário".');
  if (quem.colab && j.declaracao && acao !== 'ocorreu') throw new ErroNegocio('Você já informou. Agora sua liderança confirma.', 409);

  // Onde a pessoa está
  const origem = await avaliarOrigem(db, req, empresa, (body.local ?? null) as Local | null, { setor_id: j.setor_id, area_id: j.area_id });
  let fora = false;
  let motivoFora: string | null = null;
  const precisaPresenca = !(quem.colab && acao === 'ocorreu'); // confirmar a própria falta pode ser de casa
  // Horário a informar: o colaborador DENTRO da unidade confirma sozinho; de fora (ou sem como verificar), vira declaração para a gestão conferir
  const colabConfirmaSozinho = !!quem.colab && acao === 'horario' && aInformar && origem.verificavel && origem.presente;
  const colabDeclaraDeFora = !!quem.colab && acao === 'horario' && aInformar && !colabConfirmaSozinho;
  if (precisaPresenca && !colabDeclaraDeFora && empresa.exigir_presenca !== false && origem.verificavel && !origem.presente) {
    if (quem.colab)
      throw new ErroNegocio('Para confirmar, use o quiosque da empresa ou esteja na unidade com a localização do celular ativada.', 403);
    motivoFora = textoLimpo(body.motivo_fora, 500);
    if (motivoFora.length < 10)
      throw new ErroForaDaUnidade('Você está fora da unidade. Para confirmar mesmo assim, escreva o motivo (fica registrado e visível para supervisão e RH).');
    fora = true;
  }
  const origemGravar = { ...origem, motivo_fora: motivoFora };
  const agoraIso = new Date().toISOString();
  const cabecalho = `${j.colaborador_nome} (crachá ${j.colaborador_cracha}) em ${fmtData(j.data)}`;
  const rodape = `confirmado por ${desc}, ${origem.texto}, às ${agora.hora}${fora ? ` — FORA da unidade, motivo: ${motivoFora}` : ''}`;
  const comum = {
    confirmado_em: agoraIso,
    confirmado_por_desc: desc,
    confirmacao_origem: origemGravar,
    confirmado_fora: fora,
    lembrete_enviado: true,
  };

  // O que o colaborador declara a favor dele fica registrado e só vale depois que a gestão confirmar
  if (quem.colab && (acao === 'compareceu' || acao === 'horario') && !colabConfirmaSozinho) {
    let horas: Record<string, string> | null = null;
    if (acao === 'horario') {
      horas = {};
      for (const c of camposPrev(j.tipo)) {
        const v = String(body[c] ?? '');
        if (!RE_HORA.test(v)) throw new ErroNegocio('Preencha o horário real.');
        horas[c] = v;
      }
    }
    const antesDaPergunta = !j.pergunta_em || new Date(j.pergunta_em).getTime() > Date.now();
    const { data: nova } = await db
      .from('justificativas')
      .update({
        declaracao: acao,
        declaracao_em: agoraIso,
        declaracao_horas: horas,
        declaracao_origem: origemGravar,
        lembrete_enviado: true,
        // a gestão é chamada agora (se ainda não tinha sido)
        ...(j.status === 'aprovado' && antesDaPergunta ? { pergunta_em: agoraIso, pergunta_enviada: false } : {}),
      })
      .eq('id', j.id)
      .eq('status', j.status)
      .is('declaracao', null)
      .select('*')
      .maybeSingle();
    if (!nova) throw new ErroNegocio('A justificativa mudou agora há pouco. Atualize a tela.', 409);
    const oque = acao === 'compareceu' ? 'que veio trabalhar' : `o horário real (${Object.entries(horas!).map(([c, v]) => `${rotuloCampo(j.tipo, c as 'hora_chegada')} ${v}`).join(', ')})`;
    await auditar(db, {
      empresaId: empresa.id, ator, acao: 'justificativa.colaborador_declarou', entidade: 'justificativa', entidadeId: j.id, req,
      detalhes: { resumo: `${j.colaborador_nome} (crachá ${j.colaborador_cracha}) declarou ${oque} em ${fmtData(j.data)}, ${origem.texto}, às ${agora.hora}. Aguarda a gestão confirmar.`, origem: origem.texto, ip: origem.ip },
    });
    await enviarEmailsAgendados(db, empresa, 20).catch((e) => console.error('agendados', e));
    return {
      mensagem: colabDeclaraDeFora
        ? `Registrado. Como a confirmação não foi feita de dentro da unidade (${origem.texto}), sua liderança vai conferir o horário antes de avisar o RH.`
        : j.status === 'aprovado'
          ? 'Registrado. Sua liderança vai confirmar; só depois disso o RH é avisado.'
          : 'Registrado. Sua liderança vê isso junto com a aprovação.',
      fora: false,
    };
  }

  if (acao === 'compareceu') {
    const avisoJaFoi = j.status === 'aprovado' && (j.email_enviado || !!j.previsto_enviado_em);
    const { data: nova } = await db
      .from('justificativas')
      .update({
        ...comum,
        status: 'cancelado',
        confirmacao: 'compareceu',
        email_agendado: false,
        previsto_pendente: false,
        email_extra_pendente: avisoJaFoi ? 'cancelamento' : null,
      })
      .eq('id', j.id)
      .eq('status', j.status)
      .select('*')
      .maybeSingle();
    if (!nova) throw new ErroNegocio('A justificativa mudou agora há pouco. Atualize a tela.', 409);
    const resumo = `Comparecimento de ${cabecalho} ${rodape}`;
    await auditar(db, {
      empresaId: empresa.id, ator, acao: 'justificativa.comparecimento_confirmado', entidade: 'justificativa', entidadeId: j.id, req,
      detalhes: { resumo, colaborador: j.colaborador_nome, cracha: j.colaborador_cracha, data: j.data, tipo: j.tipo, confirmado_por: desc, origem: origem.texto, ip: origem.ip, fora, motivo_fora: motivoFora },
    });
    await evento(db, nova as Just, 'justificativa.cancelada');
    await enviarEmailsAgendados(db, empresa, 20).catch((e) => console.error('agendados', e));
    return {
      mensagem: avisoJaFoi
        ? 'Comparecimento confirmado. O RH vai receber o cancelamento do aviso.'
        : 'Comparecimento confirmado. O aviso foi cancelado.',
      fora,
    };
  }

  if (acao === 'ocorreu') {
    const { data: nova } = await db
      .from('justificativas')
      .update({ ...comum, confirmacao: 'confirmada', email_agendado: !j.email_enviado, email_liberar_em: agoraIso, previsto_pendente: false })
      .eq('id', j.id)
      .eq('status', 'aprovado')
      .is('confirmacao', null)
      .select('*')
      .maybeSingle();
    if (!nova) throw new ErroNegocio('A justificativa mudou agora há pouco. Atualize a tela.', 409);
    const resumo = `${j.tipo === 'falta' ? 'Falta' : 'Ocorrência como avisado'} de ${cabecalho} ${rodape}`;
    await auditar(db, {
      empresaId: empresa.id, ator, acao: 'justificativa.ocorrencia_confirmada', entidade: 'justificativa', entidadeId: j.id, req,
      detalhes: { resumo, colaborador: j.colaborador_nome, cracha: j.colaborador_cracha, data: j.data, tipo: j.tipo, confirmado_por: desc, origem: origem.texto, ip: origem.ip, fora, motivo_fora: motivoFora },
    });
    await enviarEmailsAgendados(db, empresa, 20).catch((e) => console.error('agendados', e));
    return {
      mensagem: emHorarioAdministrativo(empresa)
        ? 'Confirmado. O e-mail oficial foi enviado ao RH.'
        : `Confirmado. O e-mail oficial para o RH sai ${proximoExpediente(empresa)} (horário administrativo).`,
      fora,
    };
  }

  // Horário real
  const campos = camposPrev(j.tipo);
  const horas = { hora_chegada: j.hora_chegada, hora_saida: j.hora_saida, hora_retorno: j.hora_retorno };
  for (const c of campos) {
    const v = String(body[c] ?? '');
    if (!RE_HORA.test(v)) throw new ErroNegocio('Preencha o horário real.');
    horas[c] = v;
  }
  if ((j.tipo === 'intervalo' || j.tipo === 'saida_expediente') && hm(horas.hora_retorno) === hm(horas.hora_saida)) throw new ErroNegocio('O retorno precisa ser diferente da saída.');
  const prev = {
    previsto_chegada: j.previsto_chegada ?? j.hora_chegada,
    previsto_saida: j.previsto_saida ?? j.hora_saida,
    previsto_retorno: j.previsto_retorno ?? j.hora_retorno,
  };
  const { data: turno } = await db.from('turnos').select('inicio, fim, intervalo_min').eq('id', j.turno_id).maybeSingle();
  const novosMin = turno ? calcularMinutos(j.tipo, horas, turno, j.situacao) : j.minutos;
  const mudou = campos.some((c) => hm(horas[c]) !== hm(prev[PREVISTO_DE[c]]));
  const piora = (novosMin ?? 0) - (j.minutos ?? 0);
  // Acima da tolerância, a liderança revalida (se foi a própria liderança que registrou, já vale como validação)
  // (no horário a informar a liderança já aprovou o motivo e não havia previsão: não revalida)
  const revalidar = !!quem.colab && !aInformar && mudou && piora > (empresa.tolerancia_ajuste_min ?? 10);
  const base = { ...comum, ...horas, ...prev, minutos: novosMin, confirmacao: mudou ? 'ajustada' : 'confirmada' };
  let upd: Record<string, unknown>;
  if (revalidar) {
    upd = { ...base, status: 'pendente', nivel_atual: 1, niveis_exigidos: 1, cargos_nivel2: null, ajuste_horario: true, escalado_em: null, email_agendado: false, previsto_pendente: false };
  } else if (j.status === 'aprovado') {
    upd = j.email_enviado
      ? { ...base, email_extra_pendente: mudou ? 'retificacao' : null }
      : { ...base, email_agendado: true, email_liberar_em: agoraIso, previsto_pendente: false };
  } else {
    upd = base;
  }
  const { data: nova } = await db.from('justificativas').update(upd).eq('id', j.id).eq('status', j.status).select('*').maybeSingle();
  if (!nova) throw new ErroNegocio('A justificativa mudou agora há pouco. Atualize a tela.', 409);
  const n = nova as Just;
  const mud = mudancasHorario(n).map(([k, v]) => `${k.toLowerCase()} ${v}`).join('; ');
  const resumo = `Horário real de ${cabecalho}: ${aInformar ? campos.map((c) => `${rotuloCampo(j.tipo, c).toLowerCase()} ${hm(horas[c])} (informado depois; o colaborador não sabia o horário)`).join('; ') : mud || 'conforme o previsto'} — ${rodape}${revalidar ? ' · acima da tolerância, voltou para revalidação da liderança' : ''}`;
  await auditar(db, {
    empresaId: empresa.id, ator, acao: 'justificativa.horario_confirmado', entidade: 'justificativa', entidadeId: j.id, req,
    detalhes: { resumo, colaborador: j.colaborador_nome, cracha: j.colaborador_cracha, data: j.data, tipo: j.tipo, confirmado_por: desc, origem: origem.texto, ip: origem.ip, fora, motivo_fora: motivoFora, revalidar },
  });
  if (revalidar) await avisarPendente(db, empresa, n).catch((e) => console.error('avisar ajuste', e));
  await enviarEmailsAgendados(db, empresa, 20).catch((e) => console.error('agendados', e));
  let mensagem: string;
  if (revalidar) mensagem = `Horário registrado. Como passou ${piora} min do previsto (tolerância de ${empresa.tolerancia_ajuste_min ?? 10} min), a liderança vai revalidar.`;
  else if (j.status === 'pendente') mensagem = 'Horário registrado. Ele já vai junto quando a liderança aprovar.';
  else if (j.email_enviado) mensagem = mudou ? 'Horário registrado. O RH vai receber a retificação.' : 'Horário confirmado, igual ao previsto.';
  else if (colabConfirmaSozinho) mensagem = `Horário registrado (${origem.texto}). ${emHorarioAdministrativo(empresa) ? 'O e-mail oficial foi enviado ao RH.' : `O e-mail oficial para o RH sai ${proximoExpediente(empresa)}.`}`;
  else mensagem = 'Horário confirmado. A justificativa oficial vai para o RH com o horário real.';
  return { mensagem, fora, revalidar };
}
