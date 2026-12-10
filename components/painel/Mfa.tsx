'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';

/** Cadastro do app autenticador (Google Authenticator, Microsoft Authenticator, Authy…) */
export function CadastrarMfa({ aoConcluir }: { aoConcluir: () => void }) {
  const sb = supabaseBrowser();
  const [fator, setFator] = useState<{ id: string; qr: string; segredo: string } | null>(null);
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    (async () => {
      // remove cadastros abandonados (não verificados)
      const { data: l } = await sb.auth.mfa.listFactors();
      for (const f of (l?.all ?? []).filter((x) => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `App ${new Date().toISOString().slice(0, 16)}` });
      if (error || !data) return setErro('Não foi possível iniciar o cadastro. Tente novamente.');
      setFator({ id: data.id, qr: data.totp.qr_code, segredo: data.totp.secret });
    })();
  }, [sb]);

  async function verificar(e: React.FormEvent) {
    e.preventDefault();
    if (!fator) return;
    setOcupado(true);
    setErro('');
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo.trim() });
    setOcupado(false);
    if (error) return setErro('Código incorreto ou expirado. Confira o horário do celular e tente de novo.');
    aoConcluir();
  }

  return (
    <form onSubmit={verificar} className="coluna-gap">
      <ol className="leitura" style={{ paddingLeft: 18, margin: 0 }}>
        <li>Instale um app autenticador no celular (Google Authenticator, Microsoft Authenticator ou Authy).</li>
        <li>No app, escolha “adicionar conta” e leia o QR code abaixo.</li>
        <li>Digite o código de 6 dígitos que aparecer.</li>
      </ol>
      {fator ? (
        <>
          <img src={fator.qr} alt="QR code para o app autenticador" width={200} height={200} style={{ alignSelf: 'center', background: '#fff', padding: 8, borderRadius: 12 }} />
          <div className="dica">Não consegue ler? Digite esta chave no app: <span className="codigo" style={{ display: 'inline-block', padding: '2px 6px' }}>{fator.segredo}</span></div>
        </>
      ) : (
        !erro && <div className="meta">Gerando QR code…</div>
      )}
      <label className="campo">Código de 6 dígitos
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} required />
      </label>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      <button className="btn" disabled={ocupado || !fator || codigo.length !== 6}>{ocupado ? 'Verificando…' : 'Ativar'}</button>
    </form>
  );
}

/** Pede o código no login quando a pessoa já tem o autenticador */
export function DesafioMfa({ aoConcluir }: { aoConcluir: () => void }) {
  const sb = supabaseBrowser();
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function verificar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setErro('');
    const { data } = await sb.auth.mfa.listFactors();
    const f = data?.totp?.[0];
    if (!f) {
      setOcupado(false);
      return setErro('Nenhum autenticador cadastrado.');
    }
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: codigo.trim() });
    setOcupado(false);
    if (error) return setErro('Código incorreto ou expirado.');
    aoConcluir();
  }

  return (
    <form onSubmit={verificar} className="coluna-gap">
      <p className="leitura" style={{ margin: 0 }}>Abra o app autenticador no seu celular e digite o código de 6 dígitos.</p>
      <label className="campo">Código
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} autoFocus required />
      </label>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      <button className="btn" disabled={ocupado || codigo.length !== 6}>{ocupado ? 'Verificando…' : 'Confirmar'}</button>
      <button type="button" className="botao-link" onClick={() => sb.auth.signOut()}>Sair</button>
    </form>
  );
}
