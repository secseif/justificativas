'use client';

import { useEffect, useRef, useState } from 'react';

export type Notif = { id: string; tipo: string; titulo: string; corpo: string | null; url: string | null; lida: boolean; criado_em: string };

function quando(iso: string) {
  const d = new Date(iso);
  const min = Math.floor((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.floor(h / 24);
  if (dias < 7) return `há ${dias} d`;
  return d.toLocaleDateString('pt-BR');
}

/**
 * Sininho de notificações, usado pelo gestor e pelo colaborador.
 * As funções de buscar/marcar são injetadas (cada app usa sua própria API).
 */
export function Sininho({
  carregar,
  marcar,
  aoAbrirItem,
}: {
  carregar: () => Promise<{ itens: Notif[]; naoLidas: number }>;
  marcar: (id?: string) => Promise<void>;
  aoAbrirItem?: (n: Notif) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<Notif[]>([]);
  const [naoLidas, setNaoLidas] = useState(0);
  const [pos, setPos] = useState({ top: 64, right: 8 });
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const atualizar = () => carregar().then((r) => { setItens(r.itens); setNaoLidas(r.naoLidas); }).catch(() => {});
    atualizar();
    const t = setInterval(atualizar, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  async function alternar() {
    const novo = !aberto;
    if (novo && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      const largura = Math.min(320, window.innerWidth - 16);
      const rightMax = Math.max(8, window.innerWidth - largura - 8); // garante que não saia pela esquerda
      const right = Math.min(Math.max(8, Math.round(window.innerWidth - r.right)), rightMax);
      setPos({ top: Math.round(r.bottom + 8), right });
    }
    setAberto(novo);
    if (novo && naoLidas > 0) {
      setNaoLidas(0);
      setItens((xs) => xs.map((x) => ({ ...x, lida: true })));
      await marcar().catch(() => {});
    }
  }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button ref={btnRef} onClick={alternar} aria-label="Notificações" title="Notificações" style={{ border: 'none', background: 'none', cursor: 'pointer', position: 'relative', padding: 4, color: '#fff', lineHeight: 0 }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {naoLidas > 0 && (
          <span style={{ position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16, padding: '0 4px', borderRadius: 8, background: '#E24B4A', color: '#fff', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {naoLidas > 9 ? '9+' : naoLidas}
          </span>
        )}
      </button>
      {aberto && (
        <div style={{ position: 'fixed', right: pos.right, top: pos.top, width: 'min(320px, calc(100vw - 16px))', maxHeight: 'min(70vh, 460px)', overflowY: 'auto', background: '#fff', color: '#16191D', border: '1px solid #e5e2db', borderRadius: 12, boxShadow: '0 12px 34px rgba(0,0,0,.2)', zIndex: 3000 }}>
          <div style={{ padding: '10px 14px', fontWeight: 600, borderBottom: '1px solid #eee', fontSize: 14, position: 'sticky', top: 0, background: '#fff' }}>Notificações</div>
          {itens.length === 0 && <div style={{ padding: 16, fontSize: 13, color: '#777' }}>Nada por aqui ainda.</div>}
          {itens.map((n) => {
            const Tag = aoAbrirItem ? 'button' : 'div';
            return (
              <Tag
                key={n.id}
                onClick={aoAbrirItem ? () => { setAberto(false); aoAbrirItem(n); } : undefined}
                style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: n.lida ? 'transparent' : '#eef6f3', cursor: aoAbrirItem ? 'pointer' : 'default', padding: '10px 14px', borderBottom: '1px solid #f0efe9' }}
              >
                <div style={{ fontSize: 13, fontWeight: 600 }}>{n.titulo}</div>
                {n.corpo && <div style={{ fontSize: 12, color: '#555', marginTop: 2, lineHeight: 1.35 }}>{n.corpo}</div>}
                <div style={{ fontSize: 11, color: '#999', marginTop: 3 }}>{quando(n.criado_em)}</div>
              </Tag>
            );
          })}
        </div>
      )}
    </div>
  );
}
