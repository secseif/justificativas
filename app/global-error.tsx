'use client';

import { useEffect } from 'react';

/** Último recurso: se até o layout quebrar */
export default function ErroGlobal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    fetch('/api/erros', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mensagem: `Falha geral: ${error.message}`, pilha: error.stack, pagina: location.pathname, navegador: navigator.userAgent }),
      keepalive: true,
    }).catch(() => null);
  }, [error]);
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: 'Arial, sans-serif', textAlign: 'center', padding: '12vh 16px', color: '#16191D' }}>
        <h1>O sistema encontrou um problema</h1>
        <p>O erro foi registrado e o suporte avisado. Tente de novo em instantes.</p>
        {error.digest && <p style={{ color: '#5B6169' }}>Código: {error.digest}</p>}
        <button onClick={() => reset()} style={{ padding: '10px 18px', marginTop: 12 }}>Tentar de novo</button>
      </body>
    </html>
  );
}
