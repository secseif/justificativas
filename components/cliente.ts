'use client';

import { supabaseBrowser } from '@/lib/supabase-browser';

const CHAVE_QUIOSQUE = 'sj_quiosque';

/** Chave do quiosque cadastrado guardada neste aparelho (tablet da empresa) */
export function chaveQuiosque(): string | null {
  try {
    return localStorage.getItem(CHAVE_QUIOSQUE);
  } catch {
    return null;
  }
}

export function guardarChaveQuiosque(chave: string | null) {
  try {
    if (chave) localStorage.setItem(CHAVE_QUIOSQUE, chave);
    else localStorage.removeItem(CHAVE_QUIOSQUE);
  } catch {}
}

function comQuiosque(h: Record<string, string>) {
  const q = chaveQuiosque();
  if (q) h['X-Quiosque'] = q;
  return h;
}

export type LocalCapturado = { lat?: number; lng?: number; precisao?: number; erro?: string };

/** Pega a localização uma única vez (para comprovar presença na unidade). Nunca rastreia. */
export function obterLocal(timeoutMs = 12000): Promise<LocalCapturado> {
  return new Promise((res) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return res({ erro: 'indisponivel' });
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy }),
      (e) => res({ erro: e.code === 1 ? 'negado' : 'falhou' }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

/** Chamada à API como gestor (token do login Supabase) */
export async function api<T = Record<string, unknown>>(
  rota: string,
  init?: { method?: string; body?: unknown }
): Promise<{ ok: boolean; status: number; j: T & { erro?: string } }> {
  const { data } = await supabaseBrowser().auth.getSession();
  const r = await fetch(rota, {
    method: init?.method ?? 'GET',
    cache: 'no-store',
    headers: comQuiosque({ 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` }),
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

/** Chamada à API como colaborador (cookie no celular, token no quiosque) */
export async function apiColab<T = Record<string, unknown>>(
  rota: string,
  init?: { method?: string; body?: unknown; token?: string | null }
): Promise<{ ok: boolean; status: number; j: T & { erro?: string } }> {
  const headers: Record<string, string> = comQuiosque({ 'Content-Type': 'application/json' });
  if (init?.token) headers.Authorization = `Colab ${init.token}`;
  const r = await fetch(rota, {
    method: init?.method ?? 'GET',
    cache: 'no-store',
    headers,
    credentials: 'same-origin',
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

export function hojeISO(delta = 0) {
  const d = new Date();
  d.setDate(d.getDate() + delta);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function inicioDoMesISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export function baixarArquivo(nome: string, conteudo: string | Blob, tipo = 'text/csv;charset=utf-8') {
  const blob = typeof conteudo === 'string' ? new Blob([conteudo], { type: tipo }) : conteudo;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Reduz fotos grandes antes do envio (economiza dados e armazenamento) */
export async function prepararArquivo(f: File): Promise<{ arquivo: Blob; tipo: string; nome: string }> {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  let tipo = f.type || (ext === 'heic' ? 'image/heic' : ext === 'pdf' ? 'application/pdf' : '');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(tipo) || f.size < 1.5 * 1024 * 1024) {
    return { arquivo: f, tipo, nome: f.name };
  }
  try {
    const bmp = await createImageBitmap(f);
    const escala = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * escala);
    c.height = Math.round(bmp.height * escala);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
    if (blob && blob.size < f.size) {
      tipo = 'image/jpeg';
      return { arquivo: blob, tipo, nome: f.name.replace(/\.[^.]+$/, '') + '.jpg' };
    }
  } catch {}
  return { arquivo: f, tipo, nome: f.name };
}

/** Envia um comprovante: prepara no servidor, sobe direto para o Storage, confirma */
export async function enviarAnexo(justificativaId: string, f: File, token?: string | null) {
  const { arquivo, tipo, nome } = await prepararArquivo(f);
  const prep = await apiColab<{ caminho: string; token: string }>('/api/anexos', {
    method: 'POST',
    token,
    body: { etapa: 'preparar', justificativa_id: justificativaId, tipo, tamanho: arquivo.size },
  });
  if (!prep.ok) throw new Error(prep.j.erro || 'Não foi possível enviar o arquivo.');
  const { error } = await supabaseBrowser()
    .storage.from('anexos')
    .uploadToSignedUrl(prep.j.caminho, prep.j.token, arquivo, { contentType: tipo });
  if (error) throw new Error('Falha no envio do arquivo. Verifique a conexão.');
  const conf = await apiColab('/api/anexos', {
    method: 'POST',
    token,
    body: { etapa: 'confirmar', justificativa_id: justificativaId, caminho: prep.j.caminho, nome, tipo, tamanho: arquivo.size },
  });
  if (!conf.ok) throw new Error(conf.j.erro || 'Não foi possível registrar o arquivo.');
}

/** Foto de perfil: recorta quadrado no centro, reduz para 512px e devolve data URL JPEG (~50–120 KB) */
export async function fotoParaDataUrl(f: File, lado = 512): Promise<string> {
  if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|heic)$/i.test(f.name)) throw new Error('Escolha uma imagem (JPG, PNG ou WEBP).');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(f);
  } catch {
    throw new Error('Não foi possível ler esta imagem. Tente outra foto (JPG ou PNG).');
  }
  const m = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = Math.min(lado, m);
  c.getContext('2d')!.drawImage(bmp, (bmp.width - m) / 2, (bmp.height - m) / 2, m, m, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

/**
 * Cache local do aparelho: mostra na hora o que já foi carregado (inclusive depois de
 * fechar e reabrir o app instalado) e confere em segundo plano. Guarda só os dados do
 * próprio usuário e é apagado ao sair. Nunca usado no quiosque (aparelho compartilhado).
 */
const PREFIXO_CACHE = 'sj_c:';
const guarda = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }
};
export const cacheSessao = {
  ler<T>(chave: string): T | null {
    try {
      const v = guarda()?.getItem(PREFIXO_CACHE + chave);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  gravar(chave: string, valor: unknown) {
    try {
      guarda()?.setItem(PREFIXO_CACHE + chave, JSON.stringify(valor));
    } catch {}
  },
  /** apaga as chaves que começam com `prefixo` (tudo, se vazio) */
  limpar(prefixo = '') {
    try {
      const g = guarda();
      if (!g) return;
      for (const k of Object.keys(g)) if (k.startsWith(PREFIXO_CACHE + prefixo)) g.removeItem(k);
    } catch {}
  },
};

/** Mês atual (AAAA-MM) no fuso da empresa */
export function mesAtualCliente(fuso = 'America/Cuiaba') {
  try {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    return `${p.find((x) => x.type === 'year')!.value}-${p.find((x) => x.type === 'month')!.value}`;
  } catch {
    return hojeISO().slice(0, 7);
  }
}
