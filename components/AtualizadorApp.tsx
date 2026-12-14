'use client';

import { useEffect, useState } from 'react';

/**
 * Registra o service worker e, quando existe uma versão nova "esperando",
 * mostra um aviso discreto com o botão "Atualizar". Ao tocar, a nova versão
 * assume e a página recarrega sozinha — sem o usuário precisar reinstalar nada.
 * Também procura atualização ao abrir o app, ao voltar o foco e a cada 1 h.
 */
export function AtualizadorApp() {
  const [esperando, setEsperando] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let recarregando = false;

    const aoTrocarControle = () => {
      if (recarregando) return;
      recarregando = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', aoTrocarControle);

    let reg: ServiceWorkerRegistration | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;

    const aoFoco = () => {
      if (document.visibilityState === 'visible') reg?.update().catch(() => {});
    };

    // Só avisa quando JÁ existe uma versão rodando (atualização), nunca na 1ª instalação
    const considerar = (w?: ServiceWorker | null) => {
      if (w && navigator.serviceWorker.controller) setEsperando(w);
    };

    navigator.serviceWorker
      .register('/sw.js')
      .then((r) => {
        reg = r;
        considerar(r.waiting);
        r.addEventListener('updatefound', () => {
          const novo = r.installing;
          novo?.addEventListener('statechange', () => {
            if (novo.state === 'installed') considerar(novo);
          });
        });
        document.addEventListener('visibilitychange', aoFoco);
        timer = setInterval(() => reg?.update().catch(() => {}), 60 * 60 * 1000);
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', aoTrocarControle);
      document.removeEventListener('visibilitychange', aoFoco);
      if (timer) clearInterval(timer);
    };
  }, []);

  if (!esperando) return null;
  return (
    <div
      role="status"
      style={{
        position: 'fixed', left: 12, right: 12, bottom: 'max(12px, env(safe-area-inset-bottom))', zIndex: 9999,
        display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between',
        background: '#16191D', color: '#fff', borderRadius: 14, padding: '12px 16px',
        boxShadow: '0 8px 30px rgba(0,0,0,.25)', maxWidth: 520, margin: '0 auto',
      }}
    >
      <span style={{ fontSize: 15, lineHeight: 1.3 }}>Nova versão disponível.</span>
      <button
        onClick={() => esperando.postMessage({ type: 'SKIP_WAITING' })}
        style={{ flexShrink: 0, minHeight: 40, padding: '0 16px', borderRadius: 10, border: 'none', background: '#0E5E55', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}
      >
        Atualizar
      </button>
    </div>
  );
}
