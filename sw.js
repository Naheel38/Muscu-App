/* Service worker : l'app fonctionne entièrement hors connexion.
 * Stratégie « stale-while-revalidate » : réponse immédiate depuis le cache,
 * mise à jour en arrière-plan (la nouvelle version s'affiche au lancement suivant).
 * Pensez à changer CACHE quand vous modifiez les fichiers. */
const CACHE = 'muscu-v4';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './fonts/oswald.woff2',
  './js/logic.js',
  './js/data.js',
  './js/nutrition.js',
  './js/foods.js',
  './js/game.js',
  './js/photos.js',
  './js/app.js',
  './js/ui-game.js',
  './js/ui-body.js',
  './js/ui-food.js',
  './vendor/zxing.min.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  // cache: 'reload' : on retélécharge vraiment les fichiers (pas de copie périmée du navigateur)
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req.url, { cache: 'no-cache' })
        .then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => null);
      if (cached) { event.waitUntil(network); return cached; }
      const res = await network;
      if (res) return res;
      if (req.mode === 'navigate') return cache.match('./index.html');
      return new Response('Hors ligne', { status: 503 });
    })
  );
});
