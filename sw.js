// Al publicar cambios hay que subir este número: es lo que hace que el teléfono baje la versión nueva.
const VERSION = 'finanzas-v12';
const ARCHIVOS = [
  './', 'index.html', 'styles.css', 'app.js', 'anotar.js', 'ajustes.js', 'datos.js', 'dom.js', 'dona.js', 'pantalla.js', 'iconos.js', 'diagnostico.js',
  'manifest.webmanifest', 'fuentes/roboto.woff2',
  'lib/api.js', 'lib/dates.js', 'lib/deudas.js', 'lib/diagnostico.js', 'lib/exportar.js', 'lib/fijos.js', 'lib/frase.js', 'lib/frecuentes.js',
  'lib/money.js', 'lib/movimientos.js', 'lib/palabras.js', 'lib/partes.js', 'lib/periodo.js', 'lib/queue.js', 'lib/renombradas.js', 'lib/suggest.js', 'lib/summary.js', 'lib/teclado.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()),
));

self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys()
    .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()),
));

// Lo guardado primero, para abrir al instante aunque la señal sea mala.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION)
      .then((c) => (e.request.mode === 'navigate' ? c.match('./') : c.match(e.request, { ignoreSearch: true })))
      .then((r) => r ?? fetch(e.request)),
  );
});
