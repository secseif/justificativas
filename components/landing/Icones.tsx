// Ícones de traço (24×24), desenhados para a página de apresentação
const P: Record<string, string> = {
  check: 'M5 12.5l4.2 4.2L19 7',
  papel: 'M7 3h7l5 5v13H7zM14 3v5h5M9.5 13h6M9.5 17h4',
  whats: 'M4 20l1.3-4A8 8 0 1 1 8 19zM9 9.5c.3 2.4 2.6 4.8 5 5.2l1.3-1.3 2 1c-.4 1.3-1.5 2-2.8 1.8-3.5-.6-6.4-3.5-7-7C7.3 7.9 8 6.8 9.3 6.4l1 2z',
  email: 'M3.5 6.5h17v11h-17zM4 7l8 6 8-6',
  relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  alerta: 'M12 4l9 16H3zM12 10v4M12 17.2v.1',
  grafico: 'M4 20h16M7 16v-5M12 16V7M17 16v-8',
  escudo: 'M12 3l7.5 3v6c0 4.6-3.2 7.8-7.5 9-4.3-1.2-7.5-4.4-7.5-9V6zM8.8 12.2l2.2 2.2 4.4-4.6',
  cadeado: 'M6.5 11h11v9.5h-11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2.5',
  pessoas: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M16 11a2.8 2.8 0 1 0 0-5.6M17.5 14.6c1.8.5 3 2 3.3 4.4',
  camadas: 'M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 16.5l9 5 9-5',
  localizacao: 'M12 21s-6.5-6-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 15 12 21 12 21zM12 12.3a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  tablet: 'M6 3h12v18H6zM11 18h2',
  celular: 'M8 3h8v18H8zM11 18h2',
  sino: 'M6.5 16.5h11l-1.5-2.2V10a4 4 0 0 0-8 0v4.3zM10.3 19a1.9 1.9 0 0 0 3.4 0',
  camadas2: 'M4 6h16M4 12h16M4 18h10',
  lote: 'M4 5h4v4H4zM4 15h4v4H4zM11 7h9M11 17h9M5 7l1 1 1.8-2M5 17l1 1 1.8-2',
  subir: 'M12 19V6M6.5 11.5L12 6l5.5 5.5',
  troca: 'M7 7h11l-3-3M17 17H6l3 3',
  suporte: 'M4 13v-1a8 8 0 0 1 16 0v1M4 13h3v5H5a1 1 0 0 1-1-1zM20 13h-3v5h2a1 1 0 0 0 1-1zM17 18c0 1.7-1.8 2.5-4 2.5',
  pulso: 'M3 12h4l2-5 4 10 2-5h6',
  chave: 'M14.5 9.5a4 4 0 1 1-1.2-2.8M13.3 6.7L20 13.4l-2 2-1.3-1.3-1.3 1.3-1.4-1.4 1.3-1.3-1.9-1.9',
  planilha: 'M4 4h16v16H4zM4 9.5h16M4 15h16M10 4v16',
  predio: 'M4 21V7l7-3v17M11 9h9v12M7 10h1M7 14h1M7 18h1M14.5 13h2M14.5 17h2',
  estrela: 'M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.8l-5.3 2.8 1-5.8-4.2-4.1 5.9-.9z',
  download: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  seta: 'M5 12h14M13 6l6 6-6 6',
  foto: 'M4 7h3.5L9 5h6l1.5 2H20v12H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  mundo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.5 9h17M3.5 15h17M12 3c2.5 2.6 3.5 5.6 3.5 9s-1 6.4-3.5 9c-2.5-2.6-3.5-5.6-3.5-9s1-6.4 3.5-9z',
  lixeira: 'M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13',
  olho: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
};
export function Ic({ n, className }: { n: keyof typeof P | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={P[n] ?? P.check} />
    </svg>
  );
}
