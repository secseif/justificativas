'use client';

import { useState } from 'react';
import Modal from '../Modal';
import { fmtData, fmtHora, camposDe, nomeOcorrencia } from '@/lib/tipos';
import type { Just } from './tipos';

export const MOTIVOS_RECUSA = ['Sem comprovante', 'Horário não confere', 'Motivo não aceito pela política da empresa', 'Fora do prazo', 'Outro'];

/** "chegada atrasada, 26/09, 07:40" */
function resumo(j: Just) {
  const horas = camposDe(j.tipo, j.situacao).map((c) => fmtHora(j[c])).filter(Boolean).join('–');
  return `${nomeOcorrencia(j.tipo, j.situacao).toLowerCase()}, ${fmtData(j.data).slice(0, 5)}${horas ? `, ${horas}` : ''}`;
}

/**
 * Recusar em dois passos: "tem certeza?" e depois "por quê?".
 * O motivo vai para o colaborador e, formalizado por e-mail, para o DP.
 */
export default function RecusarModal({
  itens,
  aoDp,
  aoFechar,
  aoConfirmar,
}: {
  itens: Just[];
  aoDp: boolean;
  aoFechar: () => void;
  aoConfirmar: (motivo: string, obsInterna: string) => void;
}) {
  const [passo, setPasso] = useState<1 | 2>(1);
  const [chip, setChip] = useState('');
  const [texto, setTexto] = useState('');
  const [obs, setObs] = useState('');
  const um = itens.length === 1 ? itens[0] : null;
  // Motivo final: o botão escolhido + o que a pessoa escreveu
  const motivo = [chip && chip !== 'Outro' ? chip : '', texto.trim()].filter(Boolean).join(': ');
  const valido = motivo.trim().length >= 5 && !(chip === 'Outro' && texto.trim().length < 5);

  if (passo === 1) {
    return (
      <Modal titulo={um ? 'Recusar justificativa?' : `Recusar ${itens.length} justificativas?`} aoFechar={aoFechar}>
        <p style={{ margin: 0, fontSize: 16 }}>
          {um ? (
            <>Tem certeza que deseja recusar a justificativa de <strong>{um.colaborador_nome}</strong> ({resumo(um)})?</>
          ) : (
            <>Tem certeza que deseja recusar as <strong>{itens.length} justificativas selecionadas</strong>?</>
          )}
        </p>
        {!um && <p className="meta" style={{ margin: 0 }}>{itens.slice(0, 6).map((j) => j.colaborador_nome.split(' ')[0]).join(', ')}{itens.length > 6 ? ` e mais ${itens.length - 6}` : ''}.</p>}
        <div className="aviso alerta">
          Ao recusar, você assume estar ciente de que isso poderá acarretar advertência {um ? 'ao colaborador(a)' : 'aos colaboradores(as)'}. Deseja continuar?
        </div>
        <div className="acoes" style={{ justifyContent: 'flex-end' }}>
          <button className="btn pequeno neutro" onClick={aoFechar}>Não, voltar</button>
          <button className="btn pequeno perigo" onClick={() => setPasso(2)}>Sim, recusar</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal titulo={um ? `Por que recusar? · ${um.colaborador_nome}` : `Por que recusar? · ${itens.length} justificativas`} aoFechar={aoFechar}>
      <p className="meta" style={{ margin: 0 }}>
        O motivo é obrigatório{aoDp ? ' para formalizar o e-mail ao DP' : ''}.
      </p>
      <div className="chips-recusa" role="radiogroup" aria-label="Motivo da recusa">
        {MOTIVOS_RECUSA.map((m) => (
          <button type="button" key={m} role="radio" aria-checked={chip === m} className="chip-recusa" onClick={() => setChip(chip === m ? '' : m)}>{m}</button>
        ))}
      </div>
      <label className="campo">
        {chip && chip !== 'Outro' ? 'Complemento (opcional)' : 'Descreva o motivo'}
        <textarea rows={3} maxLength={900} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={chip && chip !== 'Outro' ? 'Ex.: o atestado anexado é de outra data' : ''} />
      </label>
      {motivo && <div className="aviso info" style={{ fontSize: 13 }}><strong>{um ? 'O colaborador' : 'Cada colaborador'}{aoDp ? ' e o DP vão' : ' vai'} receber:</strong> “{motivo}”</div>}
      <label className="campo">
        Observação interna (opcional)
        <textarea rows={2} maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: reincidente, avaliar advertência" />
        <span className="dica">Só {aoDp ? 'o DP e ' : ''}a gestão veem. O colaborador não recebe.</span>
      </label>
      <div className="acoes" style={{ justifyContent: 'flex-end' }}>
        <button className="btn pequeno neutro" onClick={() => setPasso(1)}>Voltar</button>
        <button className="btn pequeno perigo" disabled={!valido} onClick={() => aoConfirmar(motivo, obs.trim())}>
          {um ? 'Confirmar recusa' : `Recusar as ${itens.length}`}
        </button>
      </div>
    </Modal>
  );
}
