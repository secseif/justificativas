import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Justificativas',
    short_name: 'Justificativas',
    description: 'Saídas, atrasos, intervalos e faltas',
    start_url: '/',
    display: 'standalone',
    background_color: '#16191D',
    theme_color: '#16191D',
    lang: 'pt-BR',
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
