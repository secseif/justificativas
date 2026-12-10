/** Data e hora "agora" no fuso da empresa, como texto AAAA-MM-DD e HH:MM */
export function agoraNoFuso(fuso: string, base = new Date()) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(base);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? '00';
  const hora = v('hour') === '24' ? '00' : v('hour');
  return { data: `${v('year')}-${v('month')}-${v('day')}`, hora: `${hora}:${v('minute')}` };
}

/** Diferença em minutos entre dois "AAAA-MM-DD HH:MM" (b - a), sem depender de fuso */
export function diffMin(aData: string, aHora: string, bData: string, bHora: string) {
  const t = (d: string, h: string) => {
    const [y, m, dd] = d.split('-').map(Number);
    const [hh, mm] = h.split(':').map(Number);
    return Date.UTC(y, m - 1, dd, hh, mm) / 60000;
  };
  return t(bData, bHora) - t(aData, aHora);
}

/** Dia da semana ISO (1=segunda … 7=domingo) de uma data AAAA-MM-DD */
export function diaIso(data: string) {
  const [y, m, d] = data.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

type Expediente = { fuso: string; email_horario_inicio?: string | null; email_horario_fim?: string | null; email_dias?: number[] | null };

/** Está dentro do horário administrativo da empresa agora? */
export function emHorarioAdministrativo(e: Expediente, base = new Date()) {
  const { data, hora } = agoraNoFuso(e.fuso, base);
  const dias = e.email_dias?.length ? e.email_dias : [1, 2, 3, 4, 5];
  const ini = (e.email_horario_inicio || '07:00').slice(0, 5);
  const fim = (e.email_horario_fim || '17:00').slice(0, 5);
  return dias.includes(diaIso(data)) && hora >= ini && hora < fim;
}

/** Próximo início de expediente: dia (AAAA-MM-DD), hora (HH:MM) e quantos dias à frente. Dentro do expediente = agora. */
function proximoInicio(e: Expediente, base = new Date()) {
  const dias = e.email_dias?.length ? e.email_dias : [1, 2, 3, 4, 5];
  const ini = (e.email_horario_inicio || '07:00').slice(0, 5);
  const { data, hora } = agoraNoFuso(e.fuso, base);
  const hoje = diaIso(data);
  if (dias.includes(hoje) && hora < ini) return { data, hora: ini, k: 0, d: hoje };
  for (let k = 1; k <= 7; k++) {
    const d = ((hoje - 1 + k) % 7) + 1;
    if (dias.includes(d)) {
      const [y, m, dd] = data.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, dd + k));
      return { data: dt.toISOString().slice(0, 10), hora: ini, k, d };
    }
  }
  return null;
}

/** Texto do próximo início de expediente, ex.: "segunda-feira, 28/09, às 07:05" */
export function proximoExpediente(e: Expediente, base = new Date()) {
  const NOMES = ['', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'];
  const p = proximoInicio(e, base);
  if (!p) return `no próximo expediente às ${(e.email_horario_inicio || '07:00').slice(0, 5)}`;
  const ddmm = `${p.data.slice(8, 10)}/${p.data.slice(5, 7)}`;
  if (p.k === 0) return `hoje às ${p.hora}`;
  if (p.k === 1) return `amanhã (${NOMES[p.d]}, ${ddmm}) às ${p.hora}`;
  return `${NOMES[p.d]}, ${ddmm}, às ${p.hora}`;
}

export function saudacao(fuso: string, base = new Date()) {
  const h = Number(agoraNoFuso(fuso, base).hora.slice(0, 2));
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function dataHoraNoFuso(fuso: string, base = new Date()) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: fuso }).format(base);
}

/** Instante real (Date) de uma data e hora "de parede" no fuso da empresa */
export function instanteNoFuso(data: string, hora: string, fuso: string) {
  const [y, m, d] = data.split('-').map(Number);
  const [hh, mm] = hora.slice(0, 5).split(':').map(Number);
  let t = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const local = agoraNoFuso(fuso, new Date(t));
    t += diffMin(local.data, local.hora, data, hora.slice(0, 5)) * 60000;
  }
  return new Date(t);
}

/** Dias entre duas datas AAAA-MM-DD (b - a) */
export function diffDias(a: string, b: string) {
  return Math.round(diffMin(a, '00:00', b, '00:00') / 1440);
}
