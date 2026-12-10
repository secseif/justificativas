'use client';

import { useState } from 'react';
import Modal from '@/components/Modal';
import { api, apiColab } from '@/components/cliente';
import { SeletorImagens } from '@/components/suporte/SeletorImagens';
import type { ImagemSel } from '@/components/suporte/imagens';
import { ASSUNTOS_SUPORTE as ASSUNTOS } from '@/lib/suporte-comum';


/** Botão "Ajuda" + formulário de chamado (com protocolo e confirmação por e-mail) */
export function RelatarProblema({ como, token, slug, rodape, botao }: { como: 'gestao' | 'colaborador' | 'publico'; token?: string | null; slug?: string; rodape?: boolean; botao?: string }) {
  const [aberto, setAberto] = useState(false);
  const [assunto, setAssunto] = useState(ASSUNTOS[0]);
  const [mensagem, setMensagem] = useState('');
  const [nome, setNome] = useState('');
  const [contato, setContato] = useState('');
  const [imagens, setImagens] = useState<ImagemSel[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; texto: string } | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    const body = { assunto, mensagem, nome, contato, slug, imagens, pagina: typeof location !== 'undefined' ? location.pathname : '' };
    const r = como === 'gestao' ? await api<{ mensagem: string }>('/api/suporte', { method: 'POST', body }) : await apiColab<{ mensagem: string }>('/api/suporte', { method: 'POST', body, token });
    setEnviando(false);
    setRes({ ok: r.ok, texto: r.ok ? r.j.mensagem : r.j.erro || 'Não foi possível enviar agora.' });
    if (r.ok) {
      setMensagem('');
      setImagens([]);
    }
  }

  const fechar = () => {
    setAberto(false);
    setRes(null);
  };

  return (
    <>
      {rodape ? (
        <p className="meta" style={{ textAlign: 'center', marginTop: 24 }}>
          Precisa de ajuda? <button className="botao-link" onClick={() => setAberto(true)}>Relatar um problema</button> · <a href="/ajuda">Perguntas frequentes</a>
        </p>
      ) : botao ? (
        <button className="btn" onClick={() => setAberto(true)} style={{ alignSelf: 'flex-start' }}>{botao}</button>
      ) : (
        <button className="botao-link" onClick={() => setAberto(true)} style={{ marginRight: 14 }}>Ajuda</button>
      )}
      {aberto && (
        <Modal titulo="Relatar um problema" aoFechar={fechar}>
          {res?.ok ? (
            <div className="coluna-gap">
              <div className="aviso ok" role="status">{res.texto}</div>
              <button className="btn" onClick={fechar}>Fechar</button>
            </div>
          ) : (
            <form onSubmit={enviar} className="coluna-gap">
              <label className="campo">Assunto
                <select value={assunto} onChange={(e) => setAssunto(e.target.value)}>{ASSUNTOS.map((a) => <option key={a}>{a}</option>)}</select>
              </label>
              <label className="campo">O que aconteceu?
                <textarea rows={5} value={mensagem} onChange={(e) => setMensagem(e.target.value)} required minLength={10} maxLength={4000} placeholder="Ex.: ao clicar em Aprovar aparece a mensagem …; o e-mail da justificativa de ontem não chegou ao RH…" />
              </label>
              {como !== 'gestao' && (
                <>
                  {como === 'publico' && <label className="campo">Seu nome<input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} /></label>}
                  <label className="campo">E-mail ou telefone para a resposta{como === 'colaborador' ? ' (opcional)' : ''}
                    <input value={contato} onChange={(e) => setContato(e.target.value)} maxLength={200} required={como === 'publico'} />
                  </label>
                </>
              )}
              <SeletorImagens imagens={imagens} mudar={setImagens} />
              <p className="meta" style={{ margin: 0, fontSize: 13 }}>Enviamos junto a tela em que você está e o tipo de aparelho, para agilizar. Não inclua senhas.</p>
              {res && !res.ok && <div className="aviso erro" role="alert">{res.texto}</div>}
              <button className="btn" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar'}</button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
