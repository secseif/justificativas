'use client';

/** Barras horizontais: uma cor, valor escrito ao lado (nunca só a cor) */
export function Barras({
  itens,
  total,
  vazio = 'Sem dados no período.',
  manterZeros,
}: {
  itens: { nome: string; n: number }[];
  total: number;
  vazio?: string;
  manterZeros?: boolean;
}) {
  const lista = manterZeros ? itens : itens.filter((i) => i.n > 0);
  const max = Math.max(1, ...lista.map((i) => i.n));
  if (!lista.some((i) => i.n > 0)) return <div className="vazio">{vazio}</div>;
  const pct = (n: number) => Math.round((n / Math.max(1, total)) * 100);
  return (
    <div className="barras">
      {lista.map((i) => (
        <div className="barra-linha" key={i.nome} title={`${i.nome}: ${i.n} (${pct(i.n)}%)`}>
          <div className="barra-nome">{i.nome}</div>
          <div className="barra-trilho"><div className="barra" style={{ width: `${(i.n / max) * 100}%` }} /></div>
          <div className="barra-valor">{i.n} <span className="meta">{pct(i.n)}%</span></div>
        </div>
      ))}
    </div>
  );
}

/** Colunas verticais (horário do dia, meses) */
export function Colunas({
  valores,
  rotulos,
  marcarCada = 1,
  unidade = 'ocorrência(s)',
  larguraMin = 18,
}: {
  valores: number[];
  rotulos: string[];
  marcarCada?: number;
  unidade?: string;
  larguraMin?: number;
}) {
  const max = Math.max(1, ...valores);
  return (
    <div
      className="colunas"
      style={{ gridTemplateColumns: `repeat(${valores.length}, minmax(${larguraMin}px, 1fr))` }}
      role="img"
      aria-label={valores.map((v, i) => `${rotulos[i]}: ${v}`).join(', ')}
    >
      {valores.map((v, i) => (
        <div className="coluna" key={i} title={`${rotulos[i]}: ${v} ${unidade}`}>
          <div className="coluna-valor">{v > 0 ? v : ''}</div>
          <div className="coluna-area"><div className="coluna-barra" style={{ height: `${(v / max) * 100}%` }} /></div>
          <div className="coluna-rotulo">{i % marcarCada === 0 ? rotulos[i] : ''}</div>
        </div>
      ))}
    </div>
  );
}

/** Cor da célula da tabela de calor (um tom, claro → escuro) */
export function corCalor(v: number, max: number) {
  if (!v) return {};
  const a = 0.1 + 0.75 * (v / Math.max(1, max));
  return {
    background: `color-mix(in srgb, var(--marca) ${Math.round(a * 100)}%, white)`,
    color: a > 0.5 ? '#fff' : undefined,
  };
}
