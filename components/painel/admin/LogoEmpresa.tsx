'use client';

import { useRef, useState } from 'react';
import { api } from '../../cliente';

/** Reduz a logo no navegador (máx. 512 px), mantendo a transparência (PNG); se ficar grande, WEBP */
function prepararLogo(f: File): Promise<string> {
  return new Promise((res, rej) => {
    if (!/^image\/(png|jpe?g|webp)$/i.test(f.type)) return rej(new Error('Use uma imagem PNG, JPG ou WEBP.'));
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const esc = Math.min(1, 512 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * esc));
      c.height = Math.max(1, Math.round(img.height * esc));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let dados = c.toDataURL('image/png');
      if (dados.length > 500_000) dados = c.toDataURL('image/webp', 0.9);
      if (dados.length > 500_000) dados = c.toDataURL('image/webp', 0.7);
      res(dados);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('Não foi possível ler a imagem.'));
    };
    img.src = url;
  });
}

export default function LogoEmpresa({ url, podeEditar, aoMudar }: { url: string | null; podeEditar: boolean; aoMudar: (url: string | null) => void }) {
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const arq = useRef<HTMLInputElement>(null);

  async function escolher(f?: File) {
    if (!f) return;
    setMsg(null);
    setOcupado(true);
    try {
      const dados = await prepararLogo(f);
      const r = await api<{ logo_url: string }>('/api/admin/logo', { method: 'POST', body: { dados } });
      if (!r.ok) throw new Error(r.j.erro || 'Não foi possível enviar.');
      aoMudar(r.j.logo_url);
      setMsg({ t: 'ok', m: 'Logo atualizada. Ela já aparece no app, no painel e nos e-mails.' });
    } catch (e) {
      setMsg({ t: 'erro', m: (e as Error).message });
    } finally {
      setOcupado(false);
      if (arq.current) arq.current.value = '';
    }
  }
  async function remover() {
    setOcupado(true);
    const r = await api('/api/admin/logo', { method: 'DELETE' });
    setOcupado(false);
    if (!r.ok) return setMsg({ t: 'erro', m: r.j.erro || 'Erro.' });
    aoMudar(null);
    setMsg({ t: 'ok', m: 'Logo removida.' });
  }

  return (
    <div className="campo">
      Logo
      <div className="logo-caixa">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="Logo da empresa" /> : <span className="meta">Sem logo</span>}
      </div>
      {podeEditar && (
        <div className="acoes" style={{ flexWrap: 'wrap' }}>
          <input ref={arq} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => escolher(e.target.files?.[0])} />
          <button type="button" className="btn mini" disabled={ocupado} onClick={() => arq.current?.click()}>{ocupado ? 'Enviando…' : url ? 'Trocar imagem' : 'Enviar imagem'}</button>
          {url && <button type="button" className="btn mini contorno" disabled={ocupado} onClick={remover}>Remover</button>}
        </div>
      )}
      <span className="dica">PNG (de preferência com fundo transparente), JPG ou WEBP. O sistema ajusta o tamanho sozinho.</span>
      {msg && <div className={`aviso ${msg.t === 'ok' ? 'ok' : 'erro'}`} style={{ fontSize: 13 }}>{msg.m}</div>}
    </div>
  );
}
