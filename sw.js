// Service worker: guarda los archivos de la app para que funcione sin internet.
// IMPORTANTE: cada vez que se publique un cambio, sube el nÃºmero de VERSION.
// AsÃ­ el celular detecta la nueva versiÃ³n y muestra "Nueva versiÃ³n disponible".
// Los datos del usuario estÃ¡n en LocalStorage y no se tocan al actualizar.

const VERSION = '1.0.3';
const CACHE = 'control-tarjeta-' + VERSION;
const ARCHIVOS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './js/app.js',
  './js/store.js',
  './js/formato.js',
  './js/iconos.js',
  './js/motor/ciclos.js',
  './js/motor/intereses.js',
  './js/motor/factura.js',
  './js/perfiles/nu.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', ev => {
  // No se activa solo: espera a que el usuario toque "Actualizar".
  ev.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)));
});

self.addEventListener('activate', ev => {
  ev.waitUntil(
    caches.keys()
      .then(claves => Promise.all(claves
        .filter(k => k.startsWith('control-tarjeta-') && k !== CACHE)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', ev => {
  if (ev.data === 'ACTUALIZAR') self.skipWaiting();
  if (ev.data === 'VERSION') ev.source?.postMessage({ tipo: 'version', version: VERSION });
});

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    ev.respondWith(caches.match('./index.html').then(r => r || fetch(req)));
    return;
  }
  ev.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req)));
});
