/** Logomarca: relógio aberto + visto (a justificativa aprovada no tempo certo) */
export function Simbolo({ tamanho = 40, titulo }: { tamanho?: number; titulo?: string }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 64 64" role={titulo ? 'img' : undefined} aria-label={titulo} aria-hidden={titulo ? undefined : true}>
      <rect width="64" height="64" rx="15" fill="#0F5F55" />
      <path d="M45.41 27.82 A17 17 0 1 1 32.95 18.26" fill="none" stroke="#fff" strokeWidth="4.8" strokeLinecap="round" />
      <path d="M21.5 35 L28.5 42 L49 17.5" fill="none" stroke="#F2B544" strokeWidth="5.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Marca({ branca, href = '/' }: { branca?: boolean; href?: string }) {
  return (
    <a className={`lp-marca${branca ? ' branca' : ''}`} href={href} aria-label="Justificativas Digitais — início">
      <Simbolo />
      <span>
        <span className="n1">Justificativas</span>
        <span className="n2">DIGITAIS</span>
      </span>
    </a>
  );
}
