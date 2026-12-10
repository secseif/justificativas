'use client';

import { useEffect, useState } from 'react';
import { api } from '../cliente';

// Carrega as fotos de perfil em lote (um pedido para todos os cartões da tela) e guarda em memória.
const cache = new Map<string, string | null>();
const ouvintes = new Map<string, Set<(u: string | null) => void>>();
let fila = new Set<string>();
let agendado = false;

async function buscar() {
  agendado = false;
  const ids = [...fila];
  fila = new Set();
  if (!ids.length) return;
  const r = await api<{ fotos: Record<string, string> }>('/api/fotos', { method: 'POST', body: { ids } });
  for (const id of ids) {
    const u = r.ok ? r.j.fotos?.[id] ?? null : null;
    cache.set(id, u);
    ouvintes.get(id)?.forEach((f) => f(u));
  }
}

export function useFotoColaborador(id: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(id ? cache.get(id) ?? null : null);
  useEffect(() => {
    if (!id) return;
    if (cache.has(id)) return setUrl(cache.get(id) ?? null);
    let s = ouvintes.get(id);
    if (!s) ouvintes.set(id, (s = new Set()));
    s.add(setUrl);
    fila.add(id);
    if (!agendado) {
      agendado = true;
      setTimeout(buscar, 30);
    }
    return () => {
      s!.delete(setUrl);
    };
  }, [id]);
  return url;
}
