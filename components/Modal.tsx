'use client';

import { useEffect, useRef } from 'react';

export default function Modal({
  titulo,
  aoFechar,
  children,
  largo,
}: {
  titulo: string;
  aoFechar: () => void;
  children: React.ReactNode;
  largo?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fecharRef = useRef(aoFechar);
  fecharRef.current = aoFechar;
  useEffect(() => {
    // Foca o primeiro campo só UMA vez, ao abrir. (Antes dependia de aoFechar, que muda
    // a cada render, e por isso o foco voltava para o 1º campo enquanto a pessoa digitava.)
    const anterior = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not(.fechar)')?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fecharRef.current();
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('keydown', esc);
      anterior?.focus?.();
    };
  }, []);
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className={`modal${largo ? ' largo' : ''}`} role="dialog" aria-modal="true" aria-label={titulo} ref={ref}>
        <div className="modal-cab">
          <h2>{titulo}</h2>
          <button className="fechar" onClick={aoFechar} aria-label="Fechar">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
