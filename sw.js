const PREFIX = `tallygrove:${self.registration.scope}:`;
const CACHE = `${PREFIX}v1`;
const SHELL = ['./', './index.html', './styles.css', './icon.svg', './manifest.webmanifest', './src/app.js', './src/ui.js', './src/domain.js', './src/store.js', './src/sample.js', './src/products.js', './src/movements.js', './src/journal.js', './src/backups.js'];
const urls = new Set(SHELL.map(path => new URL(path, self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(path => new Request(new URL(path, self.registration.scope), {cache: 'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !urls.has(event.request.url)) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
});
// Do not force activation: close all tabs to apply a complete new shell together.
