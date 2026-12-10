/* Service worker: instalação como app, página offline e notificações push */
const CACHE = 'justificativas-v2';
const OFFLINE = '/offline.html';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, '/icons/192.png'])));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// Arquivos do app que nunca mudam (têm versão no nome): ficam guardados no aparelho (Cache Storage),
// e o app abre mais rápido. Dados pessoais e páginas NÃO ficam em cache.
const ESTATICO = /^\/(_next\/static\/|icons\/|fonts\/)/;
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.mode === 'navigate') {
    // Navegação: sempre da rede; sem internet, mostra aviso
    e.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
    return;
  }
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !ESTATICO.test(url.pathname)) return;
  e.respondWith(
    caches.open(CACHE).then((c) =>
      c.match(req).then(
        (salvo) =>
          salvo ||
          fetch(req).then((r) => {
            if (r.ok) c.put(req, r.clone()).then(() => c.keys()).then((ks) => { const velhos = ks.filter((k) => new URL(k.url).pathname.startsWith('/_next/')); if (velhos.length > 300) c.delete(velhos[0]); });
            return r;
          })
      )
    )
  );
});

self.addEventListener('push', (e) => {
  let d = { titulo: 'Justificativas', corpo: '', url: '/painel' };
  try {
    d = { ...d, ...e.data.json() };
  } catch {}
  e.waitUntil(
    self.registration.showNotification(d.titulo, {
      body: d.corpo,
      icon: '/icons/192.png',
      badge: '/icons/192.png',
      data: { url: d.url },
      tag: 'justificativas',
      renotify: true,
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/painel';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
      for (const c of cs) {
        if (c.url.includes('/painel') && 'focus' in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
