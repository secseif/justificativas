'use client';

import { useEffect } from 'react';
import { reportarErro } from '@/components/CapturaErros';

/** Tela amigável quando algo quebra numa página (o erro já foi registrado e o suporte avisado) */
export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportarErro(`Tela com erro: ${error.message}${error.digest ? ` (${error.digest})` : ''}`, error.stack);
  }, [error]);
  return (
    <main className="conteudo" style={{ maxWidth: 520, margin: '10vh auto', textAlign: 'center' }}>
      <h1 style={{ marginBottom: 8 }}>Algo deu errado nesta tela</h1>
      <p className="meta">O problema foi registrado e nossa equipe já foi avisada automaticamente. Você pode tentar de novo agora.</p>
      {error.digest && <p className="meta">Código para o suporte: <strong>{error.digest}</strong></p>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 16 }}>
        <button className="btn" onClick={() => reset()}>Tentar de novo</button>
        <a className="btn contorno" href="/ajuda">Ajuda e suporte</a>
      </div>
    </main>
  );
}
