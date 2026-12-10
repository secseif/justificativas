import { TIPOS, TIPOS_HORA_EXTRA, fmtData, fmtHora, nomeOcorrencia, CARGOS, STATUS_LABEL, DIAS, diaSemana, fmtMinutos } from './tipos';

export type LinhaRel = {
  id: string;
  data: string;
  tipo: string;
  setor_id: string;
  turno_id: string;
  turno_nome: string;
  area_nome?: string | null;
  colaborador_id: string;
  colaborador_nome: string;
  colaborador_cracha: string;
  hora_chegada: string | null;
  hora_saida: string | null;
  hora_retorno: string | null;
  situacao?: string | null;
  hora_fim?: string | null;
  horario_estimado?: boolean | null;
  minutos: number | null;
  categoria: string;
  motivo: string;
  modalidade: string;
  canal?: string;
  status: string;
  motivo_recusa?: string | null;
  decidido_em?: string | null;
  criado_em: string;
  setores?: { nome: string } | null;
  decisor?: { nome: string; cargo: string } | null;
  decidido_por_desc?: string | null;
  anexos?: { id: string }[];
};

export function contarPorTipo(linhas: LinhaRel[]) {
  const r: Record<string, number> = Object.fromEntries(TIPOS.map((t) => [t.id, 0]));
  for (const l of linhas) r[l.tipo] = (r[l.tipo] ?? 0) + 1;
  return r;
}

export function minutosPerdidos(linhas: LinhaRel[]) {
  return linhas.reduce((a, l) => a + (TIPOS_HORA_EXTRA.includes(l.tipo) ? 0 : l.minutos ?? 0), 0);
}

export function porMotivo(linhas: LinhaRel[]) {
  const m = new Map<string, number>();
  for (const l of linhas) m.set(l.categoria, (m.get(l.categoria) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([nome, n]) => ({ nome, n }));
}

export type ResumoColab = {
  id: string;
  nome: string;
  cracha: string;
  turno: string;
  c: Record<string, number>;
  total: number;
  minutos: number;
};

export function porColaborador(linhas: LinhaRel[]): ResumoColab[] {
  const m = new Map<string, ResumoColab>();
  for (const l of linhas) {
    let r = m.get(l.colaborador_id);
    if (!r) {
      r = { id: l.colaborador_id, nome: l.colaborador_nome, cracha: l.colaborador_cracha, turno: l.turno_nome, c: Object.fromEntries(TIPOS.map((t) => [t.id, 0])), total: 0, minutos: 0 };
      m.set(l.colaborador_id, r);
    }
    r.c[l.tipo]++;
    r.total++;
    if (!TIPOS_HORA_EXTRA.includes(l.tipo)) r.minutos += l.minutos ?? 0;
  }
  return [...m.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
}

// ---------------- CSV (abre direto no Excel em português) ----------------
function campo(v: unknown) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function gerarCsv(linhas: LinhaRel[], setorPadrao = '') {
  const cab = [
    'Data', 'Dia', 'Nome', 'Crachá', 'Setor', 'Área', 'Turno', 'Ocorrência', 'Hora chegada', 'Hora saída', 'Hora retorno', 'Hora saída (fim do turno)', 'Horário estimado',
    'Minutos fora', 'Tempo fora', 'Hora extra (min)', 'Motivo', 'Detalhes', 'Modalidade', 'Canal', 'Comprovante', 'Status', 'Motivo da recusa', 'Decidido por', 'Decidido em',
  ];
  const corpo = linhas.map((l) => [
    fmtData(l.data),
    DIAS[diaSemana(l.data)],
    l.colaborador_nome,
    l.colaborador_cracha,
    l.setores?.nome ?? setorPadrao,
    l.area_nome ?? '',
    l.turno_nome,
    nomeOcorrencia(l.tipo, l.situacao),
    fmtHora(l.hora_chegada),
    fmtHora(l.hora_saida),
    fmtHora(l.hora_retorno),
    fmtHora(l.hora_fim),
    l.horario_estimado ? 'Sim (colaborador não lembrava; confirmado pela liderança)' : '',
    TIPOS_HORA_EXTRA.includes(l.tipo) ? '' : l.minutos ?? '',
    !TIPOS_HORA_EXTRA.includes(l.tipo) && l.minutos !== null && l.minutos !== undefined ? fmtMinutos(l.minutos) : '',
    TIPOS_HORA_EXTRA.includes(l.tipo) ? l.minutos ?? '' : '',
    l.categoria,
    l.motivo,
    l.modalidade === 'antecipada' ? 'Antecipada' : 'Retroativa',
    l.canal ?? '',
    l.anexos?.length ? 'Sim' : 'Não',
    STATUS_LABEL[l.status] ?? l.status,
    l.motivo_recusa ?? '',
    l.decidido_por_desc ?? (l.decisor ? `${l.decisor.nome} (${CARGOS[l.decisor.cargo] ?? l.decisor.cargo})` : ''),
    l.decidido_em ? new Date(l.decidido_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '',
  ]);
  return '﻿' + [cab, ...corpo].map((r) => r.map(campo).join(';')).join('\r\n');
}

export function nomeArquivo(base: string) {
  return base
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}
