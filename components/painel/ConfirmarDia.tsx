'use client';

import { useState } from 'react';
import { tipoInfo, rotuloCampo, fmtHora } from '@/lib/tipos';
import { api, obterLocal, hojeISO, chaveQuiosque } from '../cliente';
import type { Just } from './tipos';

const PREV = { hora_chegada: 'previsto_chegada', hora_saida: 'previsto_saida', hora_retorno: 'previsto_retorno' } as const;

function diasEntre(a: string, b: string) {
  const t = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  return Math.round((t(b) - t(a)) / 86400000);
}

/** A gestão pode confirmar este aviso antecipado agora? (a partir do dia da ocorrência) */
export function gestaoPodeConfirmar(j: Just) {
  if (j.modalidade !== 'antecipada' || !['pendente', 'aprovado'].includes(j.status)) return false;
  if (j.confirmacao && j.confirmacao !== 'nao_confirmada') return false;
  const d = diasEntre(j.data, hojeISO());
  return d >= 0 && d <= 30;
}

/** Textos dos botões conforme a ocorrência */
function rotulos(j: Just) {
  const h = (v: string | null) => (v ? v.slice(0, 5) : '');
  switch (j.tipo) {
    case 'falta': return { ocorreu: 'Faltou · enviar ao RH', nao: 'Veio trabalhar · cancelar' };
    case 'chegada_atrasada': return { ocorreu: `Chegou às ${h(j.hora_chegada)} · enviar ao RH`, nao: 'Chegou no horário normal · cancelar' };
    case 'chegada_adiantada': return { ocorreu: `Chegou às ${h(j.hora_chegada)} · enviar ao RH`, nao: 'Não chegou antes · cancelar' };
    case 'saida_antecipada': return { ocorreu: `Saiu às ${h(j.hora_saida)} · enviar ao RH`, nao: 'Não saiu mais cedo · cancelar' };
    case 'saida_tardia': return { ocorreu: `Saiu às ${h(j.hora_saida)} · enviar ao RH`, nao: 'Saiu no horário normal · cancelar' };
    case 'saida_expediente': return { ocorreu: 'Saiu como avisou · enviar ao RH', nao: 'Não saiu · cancelar' };
    default: return { ocorreu: 'Fez o intervalo avisado · enviar ao RH', nao: 'Não saiu · cancelar' };
  }
}

/** Confirmar comparecimento ou registrar o horário real, com a origem (quiosque/GPS/rede) */
export default function ConfirmarDia({ j, aoMudar }: { j: Just; aoMudar: (msg: string) => void }) {
  const info = tipoInfo(j.tipo);
  // O confirmar do dia só existe para avisos antecipados (nunca esquecimento): campos com previsão
  const campos = (info?.campos ?? []).filter((c): c is keyof typeof PREV => c in PREV);
  const [modo, setModo] = useState<'' | 'horario' | 'compareceu' | 'ocorreu'>('');
  const [horas, setHoras] = useState<Record<string, string>>(() =>
    Object.fromEntries(campos.map((c) => [c, fmtHora(j[PREV[c]] ?? j[c])]))
  );
  const [motivoFora, setMotivoFora] = useState('');
  const [pedirMotivo, setPedirMotivo] = useState(false);
  const [ocupado, setOcupado] = useState('');
  const [erro, setErro] = useState('');

  async function enviar(acao: 'horario' | 'compareceu' | 'ocorreu') {
    setErro('');
    setOcupado(chaveQuiosque() ? 'Enviando…' : 'Obtendo localização…');
    const local = chaveQuiosque() ? null : await obterLocal();
    setOcupado('Enviando…');
    const r = await api<{ mensagem: string; fora?: boolean }>(`/api/justificativas/${j.id}/confirmar`, {
      method: 'POST',
      body: { acao, ...(acao === 'horario' ? horas : {}), local, motivo_fora: pedirMotivo ? motivoFora : undefined },
    });
    setOcupado('');
    if (r.ok) {
      setModo('');
      aoMudar(r.j.mensagem);
    } else if (r.status === 428 && r.j.fora) {
      setPedirMotivo(true);
      setErro(r.j.erro || 'Você está fora da unidade.');
    } else setErro(r.j.erro || 'Não foi possível confirmar.');
  }

  const r = rotulos(j);
  const semHora = !!j.horario_a_informar && !j.hora_chegada;
  async function confirmarDeclaracao() {
    if (j.declaracao === 'horario') {
      setHoras({ ...horas, ...(j.declaracao_horas ?? {}) });
      setModo('horario');
    } else setModo('compareceu');
  }
  if (!modo)
    return (
      <div className="coluna-gap" style={{ gap: 8 }}>
        {j.declaracao && !j.confirmacao && (
          <button className="btn pequeno contorno" onClick={confirmarDeclaracao}>
            {j.declaracao === 'compareceu' ? 'Confere: veio trabalhar · cancelar' : 'Confere o horário declarado'}
          </button>
        )}
        {j.status === 'aprovado' && !semHora && <button className="btn pequeno" onClick={() => setModo('ocorreu')}>{r.ocorreu}</button>}
        {semHora && <button className="btn pequeno" onClick={() => setModo('horario')}>Informar o horário em que chegou</button>}
        <div className="acoes">
          {j.tipo !== 'falta' && !semHora && <button className="btn mini contorno" onClick={() => setModo('horario')}>Horário diferente</button>}
          <button className="btn mini contorno" onClick={() => setModo('compareceu')}>{r.nao}</button>
        </div>
      </div>
    );

  return (
    <div className="cartao" style={{ background: '#f6f4ef' }}>
      <div className="rotulo">{modo === 'horario' ? 'Horário real' : modo === 'ocorreu' ? `${r.ocorreu}? O e-mail oficial vai para o RH.` : `${r.nao}? O aviso será cancelado e nada vai para o RH.`}</div>
      {modo === 'horario' &&
        campos.map((c) => (
          <label key={c} className="campo">{rotuloCampo(j.tipo, c)}
            <input type="time" value={horas[c] ?? ''} onChange={(e) => setHoras({ ...horas, [c]: e.target.value })} />
          </label>
        ))}
      {pedirMotivo && (
        <label className="campo">Motivo para confirmar fora da unidade (fica registrado e em destaque)
          <textarea rows={2} maxLength={500} value={motivoFora} onChange={(e) => setMotivoFora(e.target.value)} />
        </label>
      )}
      {erro && <div className="aviso erro">{erro}</div>}
      <div className="acoes">
        <button className="btn mini neutro" onClick={() => { setModo(''); setErro(''); setPedirMotivo(false); }} disabled={!!ocupado}>Voltar</button>
        <button className="btn mini" onClick={() => enviar(modo)} disabled={!!ocupado || (pedirMotivo && motivoFora.trim().length < 10)}>
          {ocupado || (modo === 'horario' ? 'Confirmar horário' : 'Confirmar')}
        </button>
      </div>
      <span className="dica">Fica registrado quem confirmou e de onde (quiosque, dentro da unidade ou rede da empresa).</span>
    </div>
  );
}
