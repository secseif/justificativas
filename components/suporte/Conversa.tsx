'use client';

import type { MensagemChamado } from '@/lib/suporte-comum';

const quando = (d: string) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Mensagens do chamado, estilo conversa (suporte à direita) */
export function Conversa({ mensagens, lado = 'cliente' }: { mensagens: MensagemChamado[]; lado?: 'cliente' | 'suporte' }) {
  return (
    <div className="conversa">
      {mensagens.map((m) => (
        <div key={m.id} className={`msg${m.autor_tipo === 'suporte' ? ' suporte' : ''}`}>
          <span className="autor">
            {m.autor_tipo === 'suporte' ? (lado === 'suporte' ? 'Você (suporte)' : 'Suporte') : m.autor_nome || 'Cliente'} · {quando(m.criado_em)}
          </span>
          {m.texto !== '(imagem)' && <span className="texto">{m.texto}</span>}
          {m.anexos.length > 0 && (
            <div className="miniaturas">
              {m.anexos.map((a) =>
                a.url ? (
                  <a key={a.id} className="miniatura" href={a.url} target="_blank" rel="noreferrer" title={a.nome ?? 'imagem'}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.url} alt={a.nome ?? 'imagem anexada'} />
                  </a>
                ) : (
                  <span key={a.id} className="meta">imagem indisponível</span>
                )
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
