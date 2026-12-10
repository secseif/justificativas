'use client';

import { useEffect, useRef, useState } from 'react';
import { reduzirImagem, type ImagemSel } from './imagens';
import { MAX_IMAGENS_SUPORTE } from '@/lib/suporte-comum';

/** Anexar prints/fotos: escolher, arrastar ou colar (Ctrl+V). Até 3. */
export function SeletorImagens({ imagens, mudar }: { imagens: ImagemSel[]; mudar: (x: ImagemSel[]) => void }) {
  const [erro, setErro] = useState('');
  const [arrastando, setArrastando] = useState(false);
  const [lendo, setLendo] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const atual = useRef(imagens);
  atual.current = imagens;

  async function adicionar(arqs: File[]) {
    setErro('');
    const cabem = MAX_IMAGENS_SUPORTE - atual.current.length;
    if (cabem <= 0) return setErro(`No máximo ${MAX_IMAGENS_SUPORTE} imagens.`);
    if (arqs.length > cabem) setErro(`No máximo ${MAX_IMAGENS_SUPORTE} imagens; ficaram as primeiras.`);
    setLendo(true);
    const novas: ImagemSel[] = [];
    for (const f of arqs.slice(0, cabem)) {
      try {
        novas.push(await reduzirImagem(f));
      } catch (e) {
        setErro(e instanceof Error ? e.message : 'Imagem inválida.');
      }
    }
    setLendo(false);
    mudar([...atual.current, ...novas]);
  }

  // colar print com Ctrl+V em qualquer lugar da janela enquanto o formulário está aberto
  useEffect(() => {
    const colar = (e: ClipboardEvent) => {
      const arqs = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      if (arqs.length) {
        e.preventDefault();
        adicionar(arqs);
      }
    };
    window.addEventListener('paste', colar);
    return () => window.removeEventListener('paste', colar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`imgs-sel${arrastando ? ' arrastando' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
      onDragLeave={() => setArrastando(false)}
      onDrop={(e) => { e.preventDefault(); setArrastando(false); adicionar([...e.dataTransfer.files]); }}
    >
      {imagens.length > 0 && (
        <div className="miniaturas">
          {imagens.map((im, i) => (
            <div className="miniatura" key={i}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={im.dados} alt={`Imagem ${i + 1}`} />
              <button type="button" aria-label="Remover imagem" onClick={() => mudar(imagens.filter((_, k) => k !== i))}>×</button>
            </div>
          ))}
        </div>
      )}
      <div className="acoes" style={{ justifyContent: 'space-between' }}>
        <span className="dica">{lendo ? 'Preparando a imagem…' : `Prints ou fotos (até ${MAX_IMAGENS_SUPORTE}): escolha, arraste ou cole com Ctrl+V.`}</span>
        {imagens.length < MAX_IMAGENS_SUPORTE && (
          <button type="button" className="btn mini contorno" onClick={() => input.current?.click()}>📎 Anexar imagem</button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { adicionar([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {erro && <div className="aviso erro" role="alert" style={{ fontSize: 13 }}>{erro}</div>}
    </div>
  );
}
