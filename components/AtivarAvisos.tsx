'use client';

import { useEffect, useState } from 'react';

function chaveUint8(base64: string) {
  const p = '='.repeat((4 - (base64.length % 4)) % 4);
  const b = atob((base64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...b].map((c) => c.charCodeAt(0)));
}

const OCULTO = 'jd_avisos_dispensado';

/**
 * Deixa as notificações "já ativadas" ao instalar o app:
 * - se a permissão já foi concedida antes (reinstalou), reinscreve SOZINHO, sem pedir nada;
 * - se ainda não decidiu, mostra um aviso em destaque com UM toque para ativar.
 * (O navegador, em especial no iPhone, exige esse toque; não dá para ativar 100% silencioso.)
 * A função `inscrever` é injetada por cada app (gestor usa api; colaborador usa apiColab).
 */
export function AtivarAvisos({ inscrever, chave }: { inscrever: (sub: unknown) => Promise<boolean>; chave?: string }) {
  const [mostrar, setMostrar] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function assinar(): Promise<boolean> {
    if (!chave) return false;
    const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
    await navigator.serviceWorker.ready;
    const atual = await reg.pushManager.getSubscription();
    const sub = atual ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveUint8(chave) }));
    return inscrever(sub.toJSON());
  }

  useEffect(() => {
    (async () => {
      try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window) || !chave) return;
        if (typeof Notification === 'undefined') return;
        const reg = await navigator.serviceWorker.getRegistration();
        const jaInscrito = !!(await reg?.pushManager.getSubscription());
        if (jaInscrito) return; // já recebe avisos neste aparelho
        if (Notification.permission === 'granted') {
          await assinar().catch(() => {}); // já autorizou antes: reativa sozinho
          return;
        }
        if (Notification.permission === 'default') {
          try { if (localStorage.getItem(OCULTO)) return; } catch {}
          setMostrar(true); // precisa de um toque
        }
      } catch {}
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  async function ativar() {
    setOcupado(true);
    try {
      if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') {
        setOcupado(false);
        return;
      }
      await assinar();
      setMostrar(false);
    } catch {
      setOcupado(false);
    }
  }

  function dispensar() {
    try { localStorage.setItem(OCULTO, '1'); } catch {}
    setMostrar(false);
  }

  if (!mostrar) return null;
  return (
    <div style={{ background: '#E1F5EE', border: '1px solid #5DCAA5', color: '#04342C', borderRadius: 12, padding: '12px 14px', margin: '12px 0', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
      <div style={{ flex: '1 1 180px', fontSize: 14, lineHeight: 1.35 }}>
        <strong>Ativar notificações?</strong> Receba os avisos direto neste aparelho.
      </div>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        <button onClick={ativar} disabled={ocupado} style={{ minHeight: 38, padding: '0 14px', borderRadius: 9, border: 'none', background: '#0E5E55', color: '#fff', fontWeight: 700, fontSize: 14 }}>
          {ocupado ? 'Ativando…' : 'Ativar'}
        </button>
        <button onClick={dispensar} style={{ minHeight: 38, padding: '0 10px', borderRadius: 9, border: 'none', background: 'transparent', color: '#0F6E56', fontSize: 14 }}>
          Agora não
        </button>
      </div>
    </div>
  );
}
