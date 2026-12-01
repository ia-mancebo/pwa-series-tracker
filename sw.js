const CACHE_PREFIX = 'tvtime-shell';
const CACHE_VERSION = 'v3';
const CACHE_NAME = `${CACHE_PREFIX}-${CACHE_VERSION}`;

const IMAGE_CACHE_PREFIX = 'tvtime-images';
const IMAGE_CACHE_VERSION = 'v1';
const IMAGE_CACHE_NAME = `${IMAGE_CACHE_PREFIX}-${IMAGE_CACHE_VERSION}`;
const IMAGE_HOSTS = ['image.tmdb.org', 's4.anilist.co'];

function isImageUrl(url) {
  return IMAGE_HOSTS.includes(url.hostname);
}

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './src/styles.css',
  './src/main.js',
  './src/store.js',
  './src/fs.js',
  './src/model.js',
  './src/sync.js',
  './src/search.js',
  './src/cache.js',
  './src/tmdb.js',
  './src/anilist.js',
  './src/import.js',
  './src/news.js',
  './src/precache.js',
  './src/refresh.js',
  './src/ui/biblioteca.js',
  './src/ui/detalle.js',
  './src/ui/novedades.js',
  './src/ui/buscar.js',
  './src/ui/cola.js',
  './src/ui/ajustes.js',
  './src/ui/importar.js',
  './src/ui/recuperacion.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith(CACHE_PREFIX) || key.startsWith(IMAGE_CACHE_PREFIX)) &&
              key !== CACHE_NAME &&
              key !== IMAGE_CACHE_NAME
          )
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (isImageUrl(url)) {
    event.respondWith(
      caches.open(IMAGE_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          const network = fetch(request)
            .then((response) => {
              if (response) {
                const clone = response.clone();
                cache.put(request, clone);
              }
              return response;
            })
            .catch(() => null);
          return cached || network.then((response) => response || Response.error());
        })
      )
    );
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Este origen lo comparten varias PWAs (p. ej. /pwa-games-tracker/). El SW
  // solo debe interceptar URLs dentro de su propio scope: si una shell ajena
  // acaba bajo este SW, sus peticiones pasan de largo sin cachearse aquí.
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;

  if (request.mode === 'navigate') {
    // Network-first. El fallback offline lee solo CACHE_NAME porque el origen
    // comparte CacheStorage con otras PWAs: una búsqueda global podría
    // devolver la shell de la otra app.
    event.respondWith(
      fetch(request).catch(() =>
        caches
          .open(CACHE_NAME)
          .then((cache) =>
            cache.match('./index.html').then((res) => res || cache.match('./'))
          )
      )
    );
    return;
  }

  // Network-first para assets del shell: el origen se despliega sin bump de
  // versión; cache-first eterno servía código viejo a los clientes ya
  // instalados (main.js viejo sin cablear botones). La caché queda como
  // respaldo offline y se refresca en cada acierto.
  // network-first assets
  // La lectura/escritura se acota a CACHE_NAME por el mismo motivo que las
  // navegaciones: una búsqueda global en CacheStorage puede devolver contenido
  // de otra PWA del mismo origen para una URL propia.
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      fetch(request).then(
        (response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            return cache.put(request, clone).then(
              () => response,
              () => response
            );
          }
          return response;
        },
        () => cache.match(request).then((cached) => cached || Response.error())
      )
    )
  );
});
