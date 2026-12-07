// Service worker: guarda o app para abrir sem internet e mostra as notificações.
// Os dados ficam no cache do próprio Firestore (IndexedDB), não aqui.
// Ao publicar uma versão nova, aumente VERSAO para os celulares atualizarem.
const VERSAO = 'v6';
const CACHE = `nos-dois-${VERSAO}`;
const SHELL = [
  './',
  'index.html',
  'config.js',
  'manifest.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/badge-96.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('nos-dois-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Páginas: rede primeiro (pega atualizações), cache se estiver offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copia = res.clone(); caches.open(CACHE).then((c) => c.put('index.html', copia)); return res; })
        .catch(() => caches.match('index.html'))
    );
    return;
  }

  // Arquivos do app e SDK do Firebase (versão fixa na URL): cache primeiro, atualiza por trás.
  const mesmoSite = url.origin === self.location.origin;
  const sdkFirebase = url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/');
  const fontes = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!mesmoSite && !sdkFirebase && !fontes) return;

  e.respondWith(
    caches.match(req, { ignoreSearch: mesmoSite }).then((hit) => {
      const rede = fetch(req).then((res) => {
        if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); }
        return res;
      });
      return hit || rede;
    })
  );
});

// ---------- Notificações ----------

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  // O iOS exige mostrar uma notificação para cada push recebido.
  e.waitUntil(self.registration.showNotification(d.title || 'Nós Dois', {
    body: d.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    tag: d.tag,
    data: { url: new URL(d.url || './', self.registration.scope).href },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || self.registration.scope;
  e.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const j of janelas) {
      if (j.url.startsWith(self.registration.scope)) {
        await j.focus();
        j.postMessage({ tipo: 'abrir', url });
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
