// Conserva i file dell'app per usarla senza rete. Le spese non passano da qui.
// La pubblicazione sostituisce la versione, così ogni aggiornamento scarica file coerenti tra loro.
const VERSIONE = 'sviluppo';
const DEPOSITO = `splitwiser-${VERSIONE}`;
const FILE = [
  './', 'stile.css', 'app.js', 'archivio.js', 'modello.js', 'manifest.webmanifest',
  'carattere.woff2', 'icona-180.png', 'icona-192.png', 'icona-512.png',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(DEPOSITO).then((c) => c.addAll(FILE.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nome of await caches.keys()) {
      if (nome.startsWith('splitwiser-') && nome !== DEPOSITO) await caches.delete(nome);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const deposito = await caches.open(DEPOSITO);
    const trovato = await deposito.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    return trovato || fetch(request);
  })());
});
