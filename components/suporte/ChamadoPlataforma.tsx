'use client';

import { useCallback, useEffect, useState } from 'react';
import Modal from '@/components/Modal';
import { api } from '@/components/cliente';
import { SITUACAO_CHAMADO, type ChamadoDetalhe } from '@/lib/suporte-comum';
import { SeletorImagens } from './SeletorImagens';
import { Conversa } from './Conversa';
import type { ImagemSel } from './imagens';

/** Conversa do chamado no painel do dono da plataforma: responder com texto/imagens e mudar a situação */
export function ChamadoPlataforma({ id, aoFechar }: { id: string; aoFechar: (mudou: boolean) => void }) {
  const [c, setC] = useState<ChamadoDetalhe | null>(null);
  const [texto, setTexto] = useState('');
  const [imagens, setImagens] = useState<ImagemSel[]>([]);
  const [status, setStatus] = useState('em_andamento');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [mudou, setMudou] = useState(false);

  const carregar = useCallback(async () => {
    const r = await api<{ chamado: ChamadoDetalhe }>(`/api/plataforma/chamados/${id}`);
    if (!r.ok) return setErro(r.j.erro || 'Erro.');
    setC(r.j.chamado);
    setStatus(r.j.chamado.status === 'aberto' ? 'em_andamento' : r.j.chamado.status);
    setMudou(true);
  }, [id]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const r = await api<{ chamado: ChamadoDetalhe }>(`/api/plataforma/chamados/${id}`, { method: 'POST', body: { mensagem: texto, imagens, status } });
    setEnviando(false);
    if (!r.ok) return setErro(r.j.erro || 'Não foi possível enviar.');
    setC(r.j.chamado);
    setTexto('');
    setImagens([]);
    setMudou(true);
  }

  return (
    <Modal titulo={c ? `${c.protocolo} · ${c.assunto}` : 'Chamado'} aoFechar={() => aoFechar(mudou)} largo>
      {!c ? (
        erro ? <div className="aviso erro">{erro}</div> : <div className="meta">Carregando…</div>
      ) : (
        <div className="coluna-gap">
          <div className="meta" style={{ fontSize: 13 }}>
            <strong>{c.empresa_nome ?? 'Sem empresa'}</strong> · {c.nome ?? '—'} ({c.origem}){c.contato ? ` · ${c.contato}` : ''}
            <br />Aberto em {new Date(c.criado_em).toLocaleString('pt-BR')} · situação: <strong>{SITUACAO_CHAMADO[c.status]}</strong>
            {c.pagina && <><br />Tela: {c.pagina}</>}
            {c.navegador && <><br />Aparelho: {c.navegador.slice(0, 140)}</>}
          </div>
          <Conversa mensagens={c.mensagens} lado="suporte" />
          <form onSubmit={enviar} className="coluna-gap cartao">
            <label className="campo">Resposta (vai por e-mail para quem abriu e aparece na aba Suporte dele)
              <textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} />
            </label>
            <SeletorImagens imagens={imagens} mudar={setImagens} />
            <div className="acoes">
              <label className="campo compacto" style={{ minWidth: 200 }}>Situação
                <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  {Object.entries(SITUACAO_CHAMADO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <button className="btn pequeno" disabled={enviando || (!texto.trim() && !imagens.length && status === c.status)}>
                {enviando ? 'Enviando…' : texto.trim() || imagens.length ? 'Enviar resposta' : 'Mudar situação'}
              </button>
            </div>
            {erro && <div className="aviso erro" role="alert">{erro}</div>}
          </form>
        </div>
      )}
    </Modal>
  );
}
