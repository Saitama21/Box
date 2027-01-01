/* CAPITAL — atomic, scope-specific offline application shell. */
const VERSION = '0.1.0';
const SCOPE = self.registration.scope;
const CACHE_PREFIX = 'capital-shell:' + SCOPE + ':';
const CACHE = CACHE_PREFIX + VERSION;
// Every runtime dependency must be explicitly listed. Tests walk the source tree.
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icons/favicon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './src/app.js',
  './src/finance/model.js',
  './src/storage/store.js',
  './src/components/ui.js',
  './src/screens/dashboard.js',
  './src/screens/goals.js',
  './src/screens/history.js',
  './src/screens/plans.js',
  './src/screens/profile.js',
  './src/styles/tokens.css',
  './src/styles/components.css',
  './src/styles/app.css',
  './src/charts/charts.js',
  './src/services/offline.js'
];
const absolute = path => new URL(path, SCOPE).href;
const CORE_URLS = new Set(CORE.map(absolute));
const SHELL = absolute('./index.html');
const cachedResponse = url => caches.match(url, {cacheName:CACHE});

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // addAll is a batch operation; failed requests do not activate a partial shell.
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE.map(path => new Request(absolute(path), {cache:'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Do not touch other applications or CAPITAL installations at another scope.
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(SCOPE)) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      return await cachedResponse(SHELL) || fetch(request);
    })());
    return;
  }
  if (!CORE_URLS.has(url.href)) return;
  event.respondWith((async () => {
    const cached = await cachedResponse(url.href);
    return cached || fetch(request);
  })());
});

self.addEventListener('message', event => {
  const port = event.ports && event.ports[0];
  if (!port || event.data?.type !== 'CAPITAL_CACHE_STATUS') return;
  event.waitUntil((async () => {
    try {
      const matches = await Promise.all(CORE.map(path => cachedResponse(absolute(path))));
      const missing = CORE.filter((_, i) => !matches[i]?.ok || matches[i].type === 'opaque');
      port.postMessage({type:'CAPITAL_CACHE_STATUS', version:VERSION, scope:SCOPE,
        ready:missing.length === 0, total:CORE.length, missing});
    } catch (_) {
      port.postMessage({type:'CAPITAL_CACHE_STATUS', version:VERSION, scope:SCOPE, ready:false});
    }
  })());
});
