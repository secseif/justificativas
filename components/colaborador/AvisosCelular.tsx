'use client';

import { useEffect, useState } from 'react';
import { apiColab } from '../cliente';

function chaveUint8(base64: string) {
  const p = '='.repeat((4 - (base64.length % 4)) % 4);
  const b = atob((base64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...b].map((c) => c.charCodeAt(0)));
}

/** Liga/desliga as notificações no celular do colaborador (app instalado). */
export default function AvisosCelular({ token }: { token: string | null }) {
  const chave = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const [estado, setEstado] = useState<'sim' | 'nao' | 'indisponivel'>('nao');
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !chave) return setEstado('indisponivel');
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setEstado(sub ? 'sim' : 'nao');
    })();
  }, [chave]);

  async function ativar() {
    setOcupado(true);
    setMsg(null);
    try {
      if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') {
        setOcupado(false);
        return setMsg({ t: 'erro', m: 'Permissão de notificação negada no celular.' });
      }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveUint8(chave!) });
      const r = await apiColab('/api/colaborador/push', { method: 'POST', token, body: sub.toJSON() });
      if (!r.ok) throw new Error((r.j as { erro?: string }).erro || 'erro');
      setEstado('sim');
      setMsg({ t: 'ok', m: 'Pronto! Você vai receber avisos neste celular.' });
    } catch (e) {
      setMsg({ t: 'erro', m: `Não foi possível ativar: ${(e as Error).message || 'erro'}. No iPhone, primeiro adicione o site à tela de início.` });
    }
    setOcupado(false);
  }

  async function desativar() {
    setOcupado(true);
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await apiColab('/api/colaborador/push', { method: 'DELETE', token, body: { endpoint: sub.endpoint } });
      await sub.unsubscribe();
    }
    setEstado('nao');
    setMsg(null);
    setOcupado(false);
  }

  return (
    <div className="cartao coluna-gap" style={{ gap: 8 }}>
      <div className="rotulo">Avisos no celular</div>
      <p className="meta" style={{ margin: 0 }}>
        Receba uma notificação quando sua justificativa for registrada, aprovada ou recusada — e um lembrete se ela ainda estiver aguardando aprovação.
      </p>
      {estado === 'indisponivel' ? (
        <div className="aviso info" style={{ fontSize: 14 }}>Este aparelho ainda não aceita notificações. No celular, adicione o site à tela de início (instale o app) e tente de novo.</div>
      ) : estado === 'sim' ? (
        <button className="btn contorno" disabled={ocupado} onClick={desativar}>Desligar avisos neste celular</button>
      ) : (
        <button className="btn" disabled={ocupado} onClick={ativar}>{ocupado ? 'Ativando…' : 'Ativar avisos neste celular'}</button>
      )}
      {msg && <div className={`aviso ${msg.t === 'ok' ? 'ok' : 'erro'}`} style={{ fontSize: 14 }}>{msg.m}</div>}
    </div>
  );
}
