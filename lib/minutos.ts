/**
 * Minutos fora da jornada (ou de hora extra, na chegada adiantada e na saída após o horário), pelo horário do turno.
 * Funciona com turnos que viram a meia-noite (ex.: 22:00 às 06:00).
 * Retorna null se o turno não tiver horário cadastrado.
 */
export function paraMin(h?: string | null) {
  if (!h) return null;
  const [a, b] = h.split(':').map(Number);
  return a * 60 + b;
}

export function calcularMinutos(
  tipo: string,
  horas: { hora_chegada?: string | null; hora_saida?: string | null; hora_retorno?: string | null },
  turno: { inicio?: string | null; fim?: string | null; intervalo_min?: number | null },
  situacao?: string | null
): number | null {
  const ini = paraMin(turno.inicio);
  const fim = paraMin(turno.fim);
  const dia = 1440;

  if (tipo === 'esquecimento') return null; // só falta a marcação; não há tempo fora
  if (tipo === 'intervalo' || tipo === 'saida_expediente') {
    const s = paraMin(horas.hora_saida);
    const r = paraMin(horas.hora_retorno);
    if (s === null || r === null) return null;
    const dur = (r - s + dia) % dia;
    // Intervalo (almoço/janta): conta só o que passou do normal do turno. Pedidos antigos e saída no expediente: tudo.
    if (tipo === 'intervalo' && situacao) return Math.max(0, dur - (turno.intervalo_min ?? 0));
    return dur;
  }
  if (ini === null || fim === null) return null;

  const duracao = (fim - ini + dia) % dia || dia;
  const rel = (x: number) => (x - ini + dia) % dia; // minutos desde o início do turno

  switch (tipo) {
    case 'saida_antecipada': {
      const s = paraMin(horas.hora_saida);
      if (s === null) return null;
      const r = rel(s);
      return r >= duracao ? 0 : duracao - r;
    }
    case 'chegada_atrasada': {
      const c = paraMin(horas.hora_chegada);
      if (c === null) return null;
      const r = rel(c);
      return r > duracao ? 0 : r;
    }
    // Hora extra: minutos antes do início / depois do fim (até 12 h)
    case 'chegada_adiantada': {
      const c = paraMin(horas.hora_chegada);
      if (c === null) return null;
      const a = (ini - c + dia) % dia;
      return rel(c) > 0 && rel(c) < duracao ? 0 : a <= 720 ? a : 0;
    }
    case 'saida_tardia': {
      const s = paraMin(horas.hora_saida);
      if (s === null) return null;
      const d = (s - fim + dia) % dia;
      return rel(s) < duracao ? 0 : d <= 720 ? d : 0;
    }
    case 'falta':
      return Math.max(0, duracao - (turno.intervalo_min ?? 0));
    default:
      return null;
  }
}
