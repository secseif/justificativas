// Confere se o horário informado faz sentido para o turno e para a opção escolhida (usado no app e no servidor)

export type Sugestao = { situacao: string; rotulo: string; horaExtra?: boolean };
export type Incoerencia = {
  mensagem: string;
  sugestoes: Sugestao[];
  /** true = horário fora do turno: se a pessoa mantiver, o pedido fica marcado para a liderança */
  foraDoTurno: boolean;
};
export type TurnoRef = {
  nome?: string | null;
  inicio?: string | null;
  fim?: string | null;
  intervalo_min?: number | null;
  intervalo_inicio?: string | null;
};
type Horas = { hora_chegada?: string | null; hora_saida?: string | null; hora_retorno?: string | null; hora_fim?: string | null };

/** Tolerância para considerar o intervalo "normal" (CLT, art. 58 §1º: 5 minutos por marcação) */
export const TOLERANCIA_MIN = 5;

const paraMin = (h?: string | null) => {
  if (!h) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(h);
  return m ? +m[1] * 60 + +m[2] : null;
};
const fmt = (h?: string | null) => (h ? h.slice(0, 5) : '');
export const fmtDur = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);

const ESQ_INTERVALO: Sugestao[] = [
  { situacao: 'esq_saida_intervalo', rotulo: 'Esqueci de bater a saída' },
  { situacao: 'esq_volta_intervalo', rotulo: 'Esqueci de bater a volta' },
  { situacao: 'esq_intervalo', rotulo: 'Não bati nenhuma das duas' },
];

/**
 * null = coerente. Considera turnos que atravessam a meia-noite.
 * `situacao` é a opção escolhida (ex.: voltou_atrasado); pedidos antigos vêm sem ela.
 */
export function coerenciaTurno(tipo: string, horas: Horas, turno: TurnoRef, situacao?: string | null): Incoerencia | null {
  const ini = paraMin(turno.inicio);
  const fim = paraMin(turno.fim);
  if (ini === null || fim === null) return null;
  const DIA = 1440;
  const duracao = (fim - ini + DIA) % DIA || DIA;
  const rel = (x: number) => (x - ini + DIA) % DIA; // minutos desde o início do turno
  const antes = (x: number) => (ini - x + DIA) % DIA; // minutos antes do início
  const nomeT = turno.nome ? `turno ${turno.nome}` : 'turno';
  const faixa = `${fmt(turno.inicio)} às ${fmt(turno.fim)}`;
  const dentro = (x: number) => rel(x) <= duracao;
  const fora = (mensagem: string, sugestoes: Sugestao[] = []): Incoerencia => ({ mensagem, sugestoes, foraDoTurno: true });
  const confira = (mensagem: string, sugestoes: Sugestao[] = []): Incoerencia => ({ mensagem, sugestoes, foraDoTurno: false });

  if (tipo === 'chegada_atrasada') {
    const c = paraMin(horas.hora_chegada);
    if (c === null) return null;
    const r = rel(c);
    if (r === 0) return confira(`Seu ${nomeT} começa às ${fmt(turno.inicio)}. Chegar às ${fmt(horas.hora_chegada)} é chegar no horário, não atraso.`);
    if (r >= duracao)
      return fora(
        `Seu ${nomeT} é das ${faixa}. Chegar às ${fmt(horas.hora_chegada)} não é atraso: é ${fmtDur(antes(c))} ANTES do início do turno. Se você veio mais cedo (hora extra, convocação), o certo é "Bati adiantado".`,
        [{ situacao: 'adiantado', rotulo: 'Mudar para "Bati adiantado (hora extra)"', horaExtra: true }]
      );
    return null;
  }
  if (tipo === 'chegada_adiantada') {
    const c = paraMin(horas.hora_chegada);
    if (c === null) return null;
    const r = rel(c);
    if (r === 0) return confira(`Seu ${nomeT} começa às ${fmt(turno.inicio)}. Chegar às ${fmt(horas.hora_chegada)} é chegar no horário.`);
    if (r > 0 && r < duracao)
      return fora(`Seu ${nomeT} começa às ${fmt(turno.inicio)}. Chegar às ${fmt(horas.hora_chegada)} é ${fmtDur(r)} DEPOIS do início: isso é atraso.`, [
        { situacao: 'atraso', rotulo: 'Mudar para "Bati atrasado"' },
      ]);
    return null;
  }
  if (tipo === 'saida_antecipada') {
    const s = paraMin(horas.hora_saida);
    if (s === null) return null;
    const r = rel(s);
    if (r === 0 || r >= duracao)
      return fora(
        `Seu ${nomeT} termina às ${fmt(turno.fim)}. Sair às ${fmt(horas.hora_saida)} não é sair mais cedo${r >= duracao && r !== duracao ? ': é depois do fim do turno (hora extra)' : ''}.`,
        r > duracao ? [{ situacao: 'saiu_tarde', rotulo: 'Mudar para "Saí mais tarde (hora extra)"', horaExtra: true }] : []
      );
    return null;
  }
  if (tipo === 'saida_tardia') {
    const s = paraMin(horas.hora_saida);
    if (s === null) return null;
    const r = rel(s);
    if (r > 0 && r < duracao)
      return fora(`Seu ${nomeT} termina às ${fmt(turno.fim)}. Sair às ${fmt(horas.hora_saida)} é ${fmtDur(duracao - r)} ANTES do fim: isso é saída mais cedo.`, [
        { situacao: 'saiu_cedo', rotulo: 'Mudar para "Saí mais cedo"' },
      ]);
    if (r === duracao) return confira(`Seu ${nomeT} termina às ${fmt(turno.fim)}. Sair às ${fmt(horas.hora_saida)} é sair no horário.`);
    return null;
  }
  if (tipo === 'intervalo' || tipo === 'saida_expediente') {
    const s = paraMin(horas.hora_saida);
    const v = paraMin(horas.hora_retorno);
    if (s === null || v === null) return null;
    const oque = tipo === 'intervalo' ? 'O intervalo' : 'A saída';
    if (rel(s) >= duracao || rel(v) > duracao || rel(v) < rel(s))
      return fora(`Seu ${nomeT} é das ${faixa}. ${oque} das ${fmt(horas.hora_saida)} às ${fmt(horas.hora_retorno)} fica fora do turno. Confira os horários.`);
    if (tipo === 'saida_expediente' || !situacao) return null;

    // Intervalo: a opção escolhida combina com a duração?
    const padrao = turno.intervalo_min ?? null;
    if (!padrao) return null;
    const dur = (v - s + DIA) % DIA;
    const normal = Math.abs(dur - padrao) <= TOLERANCIA_MIN;
    const txtDur = `Seu intervalo foi de ${fmtDur(dur)}`;
    if (normal && (situacao === 'voltou_atrasado' || situacao === 'voltou_antes'))
      return confira(`${txtDur}, o normal do seu turno (${fmtDur(padrao)}). Se o que aconteceu foi uma batida que ficou faltando, escolha qual:`, ESQ_INTERVALO);
    if (situacao === 'voltou_atrasado' && dur < padrao)
      return confira(`${txtDur}, MENOS que o normal do seu turno (${fmtDur(padrao)}). Isso é voltar antes (intervalo menor).`, [
        { situacao: 'voltou_antes', rotulo: 'Mudar para "Voltei antes (intervalo menor)"' },
      ]);
    if (situacao === 'voltou_antes' && dur > padrao)
      return confira(`${txtDur}, MAIS que o normal do seu turno (${fmtDur(padrao)}). Isso é voltar atrasado (intervalo maior).`, [
        { situacao: 'voltou_atrasado', rotulo: 'Mudar para "Voltei atrasado (intervalo maior)"' },
      ]);
    const ii = paraMin(turno.intervalo_inicio);
    if (situacao === 'saiu_antes' && ii !== null && rel(s) >= rel(ii)) {
      const sug: Sugestao[] = normal ? ESQ_INTERVALO : dur > padrao ? [{ situacao: 'voltou_atrasado', rotulo: 'Mudar para "Voltei atrasado (intervalo maior)"' }] : [];
      return confira(`Seu intervalo começa às ${fmt(turno.intervalo_inicio)}. Sair às ${fmt(horas.hora_saida)} não é sair antes.${normal ? ' E a duração foi a normal.' : ''}`, sug);
    }
    return null;
  }
  if (tipo === 'esquecimento') {
    // Cada batida informada precisa estar perto do turno (até 3 h antes do início ou depois do fim)
    const folga = 180;
    for (const [campo, nome] of [['hora_chegada', 'entrada'], ['hora_saida', 'saída para o intervalo'], ['hora_retorno', 'volta do intervalo'], ['hora_fim', 'saída']] as const) {
      const x = paraMin(horas[campo]);
      if (x === null) continue;
      const r = (x - ini + folga + DIA) % DIA;
      if (r > duracao + 2 * folga)
        return fora(`Seu ${nomeT} é das ${faixa}. A ${nome} às ${fmt(horas[campo])} fica longe do seu turno. Confira o horário (ou se era outro dia).`);
    }
    const s = paraMin(horas.hora_saida);
    const v = paraMin(horas.hora_retorno);
    if (s !== null && v !== null && (v === s || rel(v) < rel(s))) return confira('A volta do intervalo precisa ser depois da saída. Confira os horários.');
    return null;
  }
  return null;
}

/** Horários do turno para quem não lembra (só os que o turno tem cadastrados) */
export function horariosDoTurno(turno: TurnoRef): Horas {
  const ii = paraMin(turno.intervalo_inicio);
  const volta = ii !== null && turno.intervalo_min ? (ii + turno.intervalo_min) % 1440 : null;
  const hhmm = (m: number | null) => (m === null ? null : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  return {
    hora_chegada: turno.inicio ? fmt(turno.inicio) : null,
    hora_saida: turno.intervalo_inicio ? fmt(turno.intervalo_inicio) : null,
    hora_retorno: hhmm(volta),
    hora_fim: turno.fim ? fmt(turno.fim) : null,
  };
}
