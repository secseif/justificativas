'use client';

import { useState } from 'react';

/** Colaborador: vai para o app da empresa pelo apelido que está no link recebido (ou direto, se houver empresa padrão) */
export function EntrarColaborador({ padrao }: { padrao: string | null }) {
  const [apelido, setApelido] = useState('');
  if (padrao) return <a className="btn contorno" href={`/e/${padrao}`}>Entrar com crachá e PIN</a>;
  return (
    <form className="coluna-gap" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); const a = apelido.trim().toLowerCase().replace(/[^a-z0-9-]/g, ''); if (a) window.location.href = `/e/${a}`; }}>
      <label className="campo">Apelido da empresa (está no link que você recebeu, depois de /e/)
        <input value={apelido} onChange={(e) => setApelido(e.target.value)} placeholder="ex.: minha-empresa" autoCapitalize="none" autoCorrect="off" />
      </label>
      <button className="btn contorno">Continuar</button>
      <span className="dica">Dica: use o link ou o QR code da portaria que a sua empresa divulgou — ele já abre direto.</span>
    </form>
  );
}
