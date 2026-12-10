export type TipoId =
  | 'chegada_atrasada'
  | 'chegada_adiantada'
  | 'saida_antecipada'
  | 'saida_tardia'
  | 'intervalo'
  | 'saida_expediente'
  | 'esquecimento'
  | 'falta';

/** hora_fim: só no esquecimento (a batida de saída do fim do turno) */
export type Campo = 'hora_chegada' | 'hora_saida' | 'hora_retorno' | 'hora_fim';

/** Tipos gravados (relatórios, regras, extratos). O colaborador escolhe pelos GRUPOS abaixo. */
export const TIPOS: { id: TipoId; label: string; curto: string; campos: Campo[] }[] = [
  { id: 'chegada_atrasada', label: 'Chegada atrasada', curto: 'Atrasos', campos: ['hora_chegada'] },
  { id: 'chegada_adiantada', label: 'Chegada adiantada', curto: 'Chegou antes', campos: ['hora_chegada'] },
  { id: 'saida_antecipada', label: 'Saída antecipada', curto: 'Saiu cedo', campos: ['hora_saida'] },
  { id: 'saida_tardia', label: 'Saída após o horário', curto: 'Saiu tarde', campos: ['hora_saida'] },
  { id: 'intervalo', label: 'Intervalo fora do padrão', curto: 'Intervalos', campos: ['hora_saida', 'hora_retorno'] },
  { id: 'saida_expediente', label: 'Saída no meio do expediente', curto: 'Saídas no exp.', campos: ['hora_saida', 'hora_retorno'] },
  { id: 'esquecimento', label: 'Esquecimento de marcação', curto: 'Esquecimentos', campos: [] },
  { id: 'falta', label: 'Falta', curto: 'Faltas', campos: [] },
];

/** Ocorrências que são tempo A MAIS (hora extra), não tempo fora da jornada */
export const TIPOS_HORA_EXTRA: string[] = ['chegada_adiantada', 'saida_tardia'];

export type GrupoId = 'chegada' | 'intervalo' | 'saida' | 'expediente' | 'falta';
export type Opcao = {
  id: string;            // situacao gravada
  tipo: TipoId;
  label: string;
  futuro?: string;       // texto quando a data é futura (aviso antecipado)
  soPassado?: boolean;   // não faz sentido para data futura (esquecimento)
  campos?: Campo[];      // horários pedidos (padrão: os do tipo)
  horaExtra?: boolean;   // sugere o motivo "Hora extra / convocação"
};
export const GRUPOS: { id: GrupoId; label: string; dica?: string; pergunta: string; opcoes: Opcao[] }[] = [
  {
    id: 'chegada', label: 'Chegada', pergunta: 'O que aconteceu na chegada?',
    opcoes: [
      { id: 'atraso', tipo: 'chegada_atrasada', label: 'Bati atrasado', futuro: 'Vou chegar atrasado' },
      { id: 'adiantado', tipo: 'chegada_adiantada', label: 'Bati adiantado (hora extra)', futuro: 'Vou chegar mais cedo (hora extra)', horaExtra: true },
      { id: 'esq_entrada', tipo: 'esquecimento', label: 'Esqueci de bater a entrada', soPassado: true, campos: ['hora_chegada'] },
    ],
  },
  {
    id: 'intervalo', label: 'Intervalo', dica: 'almoço / janta', pergunta: 'O que aconteceu no intervalo?',
    opcoes: [
      { id: 'saiu_antes', tipo: 'intervalo', label: 'Saí antes do horário', futuro: 'Vou sair antes do horário' },
      { id: 'voltou_atrasado', tipo: 'intervalo', label: 'Voltei atrasado (intervalo maior)', futuro: 'Vou voltar atrasado (intervalo maior)' },
      { id: 'voltou_antes', tipo: 'intervalo', label: 'Voltei antes (intervalo menor)', futuro: 'Vou voltar antes (intervalo menor)' },
      { id: 'esq_saida_intervalo', tipo: 'esquecimento', label: 'Esqueci de bater a saída', soPassado: true, campos: ['hora_saida'] },
      { id: 'esq_volta_intervalo', tipo: 'esquecimento', label: 'Esqueci de bater a volta', soPassado: true, campos: ['hora_retorno'] },
      { id: 'esq_intervalo', tipo: 'esquecimento', label: 'Não bati nenhuma das duas', soPassado: true, campos: ['hora_saida', 'hora_retorno'] },
    ],
  },
  {
    id: 'saida', label: 'Saída', pergunta: 'O que aconteceu na saída?',
    opcoes: [
      { id: 'saiu_cedo', tipo: 'saida_antecipada', label: 'Saí mais cedo', futuro: 'Vou sair mais cedo' },
      { id: 'saiu_tarde', tipo: 'saida_tardia', label: 'Saí mais tarde (hora extra)', futuro: 'Vou sair mais tarde (hora extra)', horaExtra: true },
      { id: 'esq_saida', tipo: 'esquecimento', label: 'Esqueci de bater a saída', soPassado: true, campos: ['hora_fim'] },
    ],
  },
  {
    id: 'expediente', label: 'Saí no meio do expediente', dica: 'consulta, banco, documentos', pergunta: '',
    opcoes: [{ id: 'expediente', tipo: 'saida_expediente', label: 'Saí no meio do expediente' }],
  },
  {
    id: 'falta', label: 'Falta', pergunta: 'O que aconteceu?',
    opcoes: [
      { id: 'faltou', tipo: 'falta', label: 'Faltei o dia', futuro: 'Vou faltar' },
      { id: 'sem_batidas', tipo: 'esquecimento', label: 'Vim trabalhar mas não bati nada', soPassado: true, campos: ['hora_chegada', 'hora_saida', 'hora_retorno', 'hora_fim'] },
    ],
  },
];

export function opcaoInfo(situacao?: string | null) {
  if (!situacao) return undefined;
  for (const g of GRUPOS) {
    const o = g.opcoes.find((x) => x.id === situacao);
    if (o) return { ...o, grupo: g.id };
  }
  return undefined;
}

/** Horários de uma justificativa (o esquecimento depende de qual batida faltou) */
export function camposDe(tipo: string, situacao?: string | null): Campo[] {
  const o = opcaoInfo(situacao);
  if (o && o.tipo === tipo && o.campos) return o.campos;
  return tipoInfo(tipo)?.campos ?? [];
}

/** Nome completo da ocorrência: "Esquecimento de marcação · volta do intervalo" */
const DETALHE: Record<string, string> = {
  esq_entrada: 'entrada',
  esq_saida_intervalo: 'saída para o intervalo',
  esq_volta_intervalo: 'volta do intervalo',
  esq_intervalo: 'saída e volta do intervalo',
  esq_saida: 'saída do fim do turno',
  sem_batidas: 'veio trabalhar e não marcou nenhuma batida',
  saiu_antes: 'saiu antes do horário',
  voltou_atrasado: 'intervalo maior',
  voltou_antes: 'intervalo menor',
};
export function nomeOcorrencia(tipo: string, situacao?: string | null) {
  if (tipo === 'intervalo' && !situacao) return 'Saída para intervalo'; // pedidos antigos
  const base = tipoInfo(tipo)?.label ?? tipo;
  const d = situacao ? DETALHE[situacao] : undefined;
  return d ? `${base} · ${d}` : base;
}

export const CARGOS: Record<string, string> = {
  lider: 'Líder',
  analista: 'Analista',
  coordenador: 'Coordenador',
  supervisor: 'Supervisor',
  gerente: 'Gerente',
  diretoria: 'Diretor',
  rh: 'RH',
  admin: 'Administrador',
};

/**
 * Hierarquia (do menor para o maior):
 *   Líder (1) < Analista (2) < Coordenador (3) < Supervisor (4) < Gerente (5) < Diretor (6)
 * Quem registra a justificativa sendo gestor só é visto e aprovado por cargo ACIMA do seu.
 * RH e administração (9) enxergam a empresa toda e são o último recurso quando ninguém acima cobre a área.
 */
export const NIVEL_CARGO: Record<string, number> = { lider: 1, analista: 2, coordenador: 3, supervisor: 4, gerente: 5, diretoria: 6, rh: 9, admin: 9 };

/** A escada de aprovação, do menor para o maior */
export const ESCADA = ['lider', 'analista', 'coordenador', 'supervisor', 'gerente', 'diretoria'];

export function nivelDoCargo(cargo?: string | null) {
  return cargo ? NIVEL_CARGO[cargo] ?? 0 : 0;
}

/** Um gestor de nível `meu` enxerga uma justificativa de alguém de nível `dele`? */
export function nivelVe(meu: number, dele: number) {
  return dele === 0 || meu > dele;
}

/** Dos `cargos`, quais podem aprovar uma justificativa registrada por alguém com `cargoSolicitante` */
export function cargosAcimaDe(cargoSolicitante: string | null | undefined, cargos: string[]) {
  const n = nivelDoCargo(cargoSolicitante);
  return n === 0 ? cargos : cargos.filter((c) => nivelVe(nivelDoCargo(c), n));
}

/** Podem aprovar (conforme a regra de cada setor) */
export const CARGOS_APROVAM = ['lider', 'analista', 'coordenador', 'supervisor', 'gerente', 'diretoria'];
/** Baixam extratos */
export const CARGOS_EXTRATO = ['analista', 'coordenador', 'supervisor', 'gerente', 'rh', 'diretoria', 'admin'];
/** Enxergam a empresa toda quando não têm escopo */
export const CARGOS_AMPLOS = ['rh', 'diretoria', 'admin'];
/** Exigem verificação em duas etapas (se a empresa ligar) */
export const CARGOS_MFA = ['rh', 'diretoria', 'admin'];
/** Administração do sistema */
export const CARGOS_ADMIN = ['admin', 'rh'];
/** Quem recebe o escalonamento */
export const CARGOS_ESCALONAMENTO = ['coordenador', 'supervisor', 'gerente'];
/** Quem é AVISADO (e-mail, celular, WhatsApp) das justificativas de colaboradores. Gerência e diretoria
 *  continuam vendo e podendo aprovar no painel, e são avisadas quando a pendência sobe (escalonamento). */
export const CARGOS_AVISO_COLAB = ['lider', 'analista', 'coordenador', 'supervisor'];

export const STATUS_LABEL: Record<string, string> = {
  pendente: 'Aguardando',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
  cancelado: 'Cancelado',
};

export function tipoInfo(id: string) {
  return TIPOS.find((t) => t.id === id);
}

export function rotuloCampo(tipo: string, campo: Campo): string {
  if (tipo === 'intervalo' || tipo === 'esquecimento') {
    if (campo === 'hora_saida') return 'Saída para intervalo';
    if (campo === 'hora_retorno') return 'Volta do intervalo';
  }
  if (tipo === 'esquecimento') {
    if (campo === 'hora_chegada') return 'Entrada';
    if (campo === 'hora_fim') return 'Saída';
  }
  if (tipo === 'saida_expediente') {
    if (campo === 'hora_saida') return 'Saiu às';
    if (campo === 'hora_retorno') return 'Voltou às';
  }
  if (campo === 'hora_chegada') return 'Hora de chegada';
  if (campo === 'hora_saida') return 'Hora de saída';
  if (campo === 'hora_fim') return 'Saída';
  return 'Hora de retorno';
}

/** Duração entre dois horários (vira a meia-noite) */
export function duracaoMin(de?: string | null, ate?: string | null) {
  if (!de || !ate) return null;
  const m = (h: string) => +h.slice(0, 2) * 60 + +h.slice(3, 5);
  return (m(ate) - m(de) + 1440) % 1440;
}

export function fmtData(d?: string | null) {
  if (!d) return '';
  const [y, m, dia] = d.slice(0, 10).split('-');
  return `${dia}/${m}/${y}`;
}

export function fmtHora(h?: string | null) {
  return h ? h.slice(0, 5) : '';
}

export function fmtMinutos(m?: number | null) {
  if (m === null || m === undefined) return '—';
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`;
}

export function fmtDataHora(iso?: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function textoMotivo(categoria?: string | null, motivo?: string | null) {
  const c = (categoria ?? '').trim();
  const m = (motivo ?? '').trim();
  if (c && m) return `${c} — ${m}`;
  return c || m;
}

export function horarioTexto(j: { tipo: string; situacao?: string | null; hora_chegada?: string | null; hora_saida?: string | null; hora_retorno?: string | null; hora_fim?: string | null }) {
  const campos = camposDe(j.tipo, j.situacao);
  if (campos.length === 0) return 'Dia inteiro';
  return campos.map((c) => `${rotuloCampo(j.tipo, c)} ${fmtHora(j[c]) || 'a informar'}`).join(' · ');
}

export type DadosLinhas = {
  data: string;
  tipo: string;
  situacao?: string | null;
  hora_chegada?: string | null;
  hora_saida?: string | null;
  hora_retorno?: string | null;
  hora_fim?: string | null;
  horario_estimado?: boolean | null;
  horario_confirmado_por?: string | null;
  categoria?: string | null;
  motivo?: string | null;
  nome: string;
  cracha: string;
  turno: string;
  setor?: string | null;
  minutos?: number | null;
};

/** Linhas "rótulo: valor" usadas no resumo e nos e-mails */
export function linhasJustificativa(j: DadosLinhas): [string, string][] {
  const linhas: [string, string][] = [
    ['Data', fmtData(j.data)],
    ['Nome', j.nome],
    ['Crachá', j.cracha],
  ];
  if (j.setor) linhas.push(['Setor', j.setor]);
  linhas.push(['Turno', j.turno], ['Ocorrência', nomeOcorrencia(j.tipo, j.situacao)]);
  const campos = camposDe(j.tipo, j.situacao);
  for (const c of campos) linhas.push([rotuloCampo(j.tipo, c), fmtHora(j[c]) || (j.horario_estimado ? 'a confirmar pela liderança' : 'a informar (o colaborador ainda não sabia)')]);
  if (j.tipo === 'esquecimento') linhas.push(['Marcação a incluir', campos.map((c) => `${rotuloCampo(j.tipo, c).toLowerCase()} ${fmtHora(j[c]) || '—'}`).join(', ')]);
  if (j.horario_estimado)
    linhas.push(['Horário', `o colaborador não lembrava; usado o horário do turno${j.horario_confirmado_por ? `, confirmado por ${j.horario_confirmado_por}` : ', a liderança confere na aprovação'}`]);
  if ((j.tipo === 'intervalo' && j.situacao) || j.tipo === 'saida_expediente') {
    const d = duracaoMin(j.hora_saida, j.hora_retorno);
    if (d !== null) linhas.push([j.tipo === 'intervalo' ? 'Duração do intervalo' : 'Tempo fora', fmtMinutos(d)]);
  }
  if (j.tipo === 'falta') linhas.push(['Falta', 'Sim, dia inteiro']);
  linhas.push(['Motivo', textoMotivo(j.categoria, j.motivo)]);
  return linhas;
}

export const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function diaSemana(d: string) {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(y, m - 1, dd).getDay();
}
