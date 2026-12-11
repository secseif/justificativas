'use client';

import { useEffect, useState } from 'react';

const CHAVE = 'sj_empresa_apelido'; // lembra a última empresa usada neste aparelho

/** Colaborador: vai para o app da empresa pelo apelido que está no link recebido (ou direto, se houver empresa padrão) */
export function EntrarColaborador({ padrao }: { padrao: string | null }) {
  const [apelido, setApelido] = useState('');

  // Lembra o apelido digitado da última vez, para não pedir toda vez neste aparelho
  useEffect(() => {
    if (padrao) return;
    try {
      const salvo = localStorage.getItem(CHAVE);
      if (salvo) setApelido(salvo);
    } catch {}
  }, [padrao]);

  function ir(a: string) {
    try { localStorage.setItem(CHAVE, a); } catch {}
    window.location.href = `/e/${a}`;
  }

  if (padrao) return <a className="btn contorno" href={`/e/${padrao}`}>Entrar com crachá e PIN</a>;
  return (
    <form className="coluna-gap" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); const a = apelido.trim().toLowerCase().replace(/[^a-z0-9-]/g, ''); if (a) ir(a); }}>
      <label className="campo">Apelido da empresa (está no link que você recebeu, depois de /e/)
        <input value={apelido} onChange={(e) => setApelido(e.target.value)} placeholder="ex.: minha-empresa" autoCapitalize="none" autoCorrect="off" />
      </label>
      <button className="btn contorno">Continuar</button>
      <span className="dica">Dica: use o link ou o QR code da portaria que a sua empresa divulgou — ele já abre direto.</span>
    </form>
  );
}
