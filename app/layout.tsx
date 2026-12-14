import type { Metadata, Viewport } from 'next';
import './globals.css';
import { CapturaErros } from '@/components/CapturaErros';
import { AtualizadorApp } from '@/components/AtualizadorApp';

export const metadata: Metadata = {
  title: 'Justificativas',
  description: 'Saídas, atrasos, intervalos e faltas — do pedido à aprovação, com rastreabilidade.',
  appleWebApp: { capable: true, title: 'Justificativas', statusBarStyle: 'black-translucent' },
  icons: { icon: [{ url: '/marca/simbolo.svg', type: 'image/svg+xml' }, { url: '/icons/192.png', type: 'image/png' }], apple: '/icons/180.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#16191D',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Archivo:wght@700;800&family=IBM+Plex+Sans:wght@400;500;600&display=swap"
        />
      </head>
      <body>
        <CapturaErros />
        <AtualizadorApp />
        {children}
      </body>
    </html>
  );
}
