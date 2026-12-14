'use client';

/** Foto redonda do usuário; sem foto, mostra as iniciais sobre a cor da marca. */
export function Avatar({ foto, nome, tamanho = 44 }: { foto?: string | null; nome: string; tamanho?: number }) {
  const iniciais =
    nome
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || '?';
  const base: React.CSSProperties = {
    width: tamanho,
    height: tamanho,
    borderRadius: '50%',
    flexShrink: 0,
    background: 'var(--marca, #0E5E55)',
    color: '#fff',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 700,
    fontSize: Math.round(tamanho * 0.38),
    overflow: 'hidden',
    objectFit: 'cover',
  };
  // eslint-disable-next-line @next/next/no-img-element
  if (foto) return <img src={foto} alt="" width={tamanho} height={tamanho} style={base} />;
  return (
    <span style={base} aria-hidden>
      {iniciais}
    </span>
  );
}
