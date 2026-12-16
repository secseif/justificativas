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
        <style dangerouslySetInnerHTML={{ __html: `
#jd-splash{position:fixed;inset:0;z-index:99999;background:#16191D;display:none;align-items:center;justify-content:center;transition:opacity .45s ease}
@media (display-mode:standalone){#jd-splash{display:flex}}
html.pwa #jd-splash{display:flex}
#jd-splash.jd-hide{opacity:0;pointer-events:none}
#jd-splash img{width:min(60vw,240px);height:auto}
` }} />
        <script dangerouslySetInnerHTML={{ __html: `try{if(window.navigator.standalone||window.matchMedia('(display-mode:standalone)').matches){document.documentElement.classList.add('pwa')}}catch(e){}` }} />
      </head>
      <body>
        <div id="jd-splash"><img src="/marca/logo-branca.svg" alt="Justificativas" /></div>
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var s=document.getElementById('jd-splash');if(!s)return;var hide=function(){s.classList.add('jd-hide');setTimeout(function(){if(s)s.remove();},500)};if(document.readyState==='complete'){setTimeout(hide,600)}else{window.addEventListener('load',function(){setTimeout(hide,600)})}setTimeout(hide,3000)}catch(e){}})();` }} />
        <CapturaErros />
        <AtualizadorApp />
        {children}
      </body>
    </html>
  );
}
