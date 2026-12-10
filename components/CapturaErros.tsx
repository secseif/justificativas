'use client';

import { useEffect } from 'react';

let enviados = 0;

/** Envia ao servidor os erros que acontecem no navegador (máx. 5 por página aberta) */
export function reportarErro(mensagem: string, pilha?: string) {
  if (enviados >= 5 || typeof window === 'undefined') return;
  enviados++;
  const corpo = JSON.stringify({ mensagem: mensagem.slice(0, 500), pilha: pilha?.slice(0, 3000), pagina: location.pathname, navegador: navigator.userAgent.slice(0, 200) });
  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/erros', new Blob([corpo], { type: 'application/json' }))) return;
  } catch {}
  fetch('/api/erros', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: true }).catch(() => null);
}

export function CapturaErros() {
  useEffect(() => {
    const aoErro = (ev: ErrorEvent) => reportarErro(ev.message || 'Erro de script', ev.error?.stack);
    const aoRejeitar = (ev: PromiseRejectionEvent) => {
      const r = ev.reason as { message?: string; stack?: string } | string;
      reportarErro(typeof r === 'string' ? r : r?.message || 'Promessa rejeitada', typeof r === 'string' ? undefined : r?.stack);
    };
    window.addEventListener('error', aoErro);
    window.addEventListener('unhandledrejection', aoRejeitar);
    return () => {
      window.removeEventListener('error', aoErro);
      window.removeEventListener('unhandledrejection', aoRejeitar);
    };
  }, []);
  return null;
}
