/* Clade Explorer Service Worker (MIT, zero-dependency, 14-host allowlist)
 * Mirrors constants and routing rules in src/services/serviceWorkerPolicy.ts.
 */
'use strict';

const SW_CACHE_VERSION = 'v2';
const SW_BUILD_ID = '__CLADE_SW_BUILD_ID__';
const SW_HAS_STAMPED_BUILD =
  typeof SW_BUILD_ID === 'string' &&
  SW_BUILD_ID.length > 0 &&
  !SW_BUILD_ID.startsWith('__');
const SW_SHELL_CACHE_NAME = SW_HAS_STAMPED_BUILD
  ? 'clade-explorer-shell-' + SW_CACHE_VERSION + '-' + SW_BUILD_ID
  : 'clade-explorer-shell-' + SW_CACHE_VERSION;
const SW_API_CACHE_NAME = 'clade-explorer-sci-api-' + SW_CACHE_VERSION;
const SW_MEDIA_CACHE_NAME = 'clade-explorer-sci-media-' + SW_CACHE_VERSION;

const SW_CURRENT_CACHES = [
  SW_SHELL_CACHE_NAME,
  SW_API_CACHE_NAME,
  SW_MEDIA_CACHE_NAME,
];

const SW_PRECACHE_SHELL_URLS = [
  '/',
  '/index.html',
  '/boot-guard.js',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/icon.svg',
];

const SW_MAX_API_CACHE_ENTRIES = 120;
const SW_MAX_MEDIA_CACHE_ENTRIES = 120;

const ALLOWED_SCIENTIFIC_API_HOSTS = new Set([
  'api.inaturalist.org',
  'api.gbif.org',
  'en.wikipedia.org',
  'commons.wikimedia.org',
  'paleobiodb.org',
  'api.opentreeoflife.org',
  'gws.gplates.org',
  'api.phylopic.org',
  'macrostrat.org',
]);

const ALLOWED_SCIENTIFIC_MEDIA_HOSTS = new Set([
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'images.phylopic.org',
  'inaturalist-open-data.s3.amazonaws.com',
  'static.inaturalist.org',
]);

function classifyServiceWorkerRequest(request, selfOrigin) {
  if (!request || typeof request.method !== 'string' || request.method.toUpperCase() !== 'GET') {
    return 'ignore';
  }

  let parsed;
  try {
    parsed = new URL(request.url);
  } catch {
    return 'ignore';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'ignore';
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return 'ignore';
  }

  if (parsed.origin === selfOrigin) {
    if (parsed.pathname === '/sw.js' || parsed.pathname.startsWith('/_feature/')) {
      return 'ignore';
    }
    if (request.mode === 'navigate' || request.destination === 'document') {
      return 'navigation-shell';
    }
    if (parsed.pathname.startsWith('/assets/')) {
      return 'same-origin-immutable-asset';
    }
    return 'same-origin-static';
  }

  if (parsed.protocol !== 'https:' || parsed.port !== '') {
    return 'ignore';
  }

  if (ALLOWED_SCIENTIFIC_API_HOSTS.has(parsed.hostname)) {
    return 'scientific-api';
  }

  if (ALLOWED_SCIENTIFIC_MEDIA_HOSTS.has(parsed.hostname)) {
    return 'scientific-media';
  }

  return 'ignore';
}

function isCacheableResponse(response) {
  return (
    Boolean(response) &&
    response.status === 200 &&
    (response.type === 'basic' ||
      response.type === 'cors' ||
      response.type === 'default')
  );
}

function extractAssetUrlsFromHtml(html) {
  const regex = /(?:src|href)=["'](\/assets\/[^"'?#]+(?:\?[^"'#]*)?)["']/gi;
  const seen = new Set();
  let match;
  while ((match = regex.exec(html)) !== null) {
    if (match[1] && match[1].startsWith('/assets/')) {
      seen.add(match[1]);
    }
  }
  return Array.from(seen);
}

function selectStaleCacheNames(existingCacheNames) {
  const active = new Set(SW_CURRENT_CACHES);
  return existingCacheNames.filter(
    (name) => name.startsWith('clade-explorer-') && !active.has(name),
  );
}

async function trimCacheEntries(cache, maxEntries) {
  const keys = await cache.keys();
  const excess = Math.max(0, keys.length - maxEntries);
  for (let i = 0; i < excess; i += 1) {
    await cache.delete(keys[i]);
  }
}

async function putBoundedCache(cacheName, key, response, maxEntries) {
  if (!isCacheableResponse(response)) {
    return;
  }
  const cache = await caches.open(cacheName);
  await cache.put(key, response);
  if (typeof maxEntries === 'number' && maxEntries > 0) {
    await trimCacheEntries(cache, maxEntries);
  }
}

async function precacheAppShell() {
  const cache = await caches.open(SW_SHELL_CACHE_NAME);
  const urlsToCache = new Set(SW_PRECACHE_SHELL_URLS);

  try {
    const indexResponse = await fetch('/index.html', { cache: 'reload' });
    if (isCacheableResponse(indexResponse)) {
      const htmlText = await indexResponse.clone().text();
      await cache.put('/index.html', indexResponse.clone());
      await cache.put('/', indexResponse);
      const discoveredAssets = extractAssetUrlsFromHtml(htmlText);
      for (const assetUrl of discoveredAssets) {
        urlsToCache.add(assetUrl);
      }
    }
  } catch {
    // Allow install to continue with static shell entries if index fetch fails transiently
  }

  await Promise.all(
    Array.from(urlsToCache).map(async (url) => {
      if (url === '/' || url === '/index.html') {
        const existing = await cache.match(url);
        if (existing) return;
      }
      try {
        const response = await fetch(url, { cache: 'reload' });
        if (isCacheableResponse(response)) {
          await cache.put(url, response);
        }
      } catch {
        // Non-fatal per-asset precache error so partial offline availability still installs
      }
    }),
  );
}

async function handleNavigationShell(request) {
  const cache = await caches.open(SW_SHELL_CACHE_NAME);
  const existingCached = (await cache.match('/index.html')) || (await cache.match('/'));
  const hasTimeoutSupport =
    typeof AbortController !== 'undefined' &&
    typeof setTimeout === 'function' &&
    Boolean(existingCached);
  const controller = hasTimeoutSupport ? new AbortController() : null;
  const timeoutId =
    controller !== null
      ? setTimeout(() => {
          controller.abort();
        }, 4500)
      : null;

  try {
    const navUrl = typeof request === 'string' ? request : request.url;
    const fetchInit = {
      cache: 'no-cache',
      credentials: 'same-origin',
      redirect: 'follow',
    };
    if (controller !== null) {
      fetchInit.signal = controller.signal;
    }
    const networkResponse = await fetch(navUrl, fetchInit);
    if (isCacheableResponse(networkResponse)) {
      await cache.put('/index.html', networkResponse.clone());
      await cache.put('/', networkResponse.clone());
      return networkResponse;
    }
    if (existingCached) {
      return existingCached;
    }
    return networkResponse;
  } catch {
    if (existingCached) return existingCached;
    return new Response('Offline — Clade Explorer app shell is not cached yet.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  } finally {
    if (timeoutId !== null && typeof clearTimeout === 'function') {
      clearTimeout(timeoutId);
    }
  }
}

async function handleImmutableAsset(request) {
  const cache = await caches.open(SW_SHELL_CACHE_NAME);
  const cached = await cache.match(request.url);
  if (cached) {
    return cached;
  }
  try {
    const allKeys = await caches.keys();
    for (const key of allKeys) {
      if (key.startsWith('clade-explorer-shell-') && key !== SW_SHELL_CACHE_NAME) {
        const legacyCache = await caches.open(key);
        const legacyMatch = await legacyCache.match(request.url);
        if (legacyMatch) {
          return legacyMatch;
        }
      }
    }
  } catch {
    // Proceed to network fetch
  }
  const networkResponse = await fetch(request);
  const contentType =
    networkResponse &&
    networkResponse.headers &&
    typeof networkResponse.headers.get === 'function'
      ? (networkResponse.headers.get('content-type') || '').toLowerCase()
      : '';
  const isErrorBody =
    contentType.includes('text/html') || contentType.includes('application/xml');
  if (isCacheableResponse(networkResponse) && !isErrorBody) {
    await cache.put(request.url, networkResponse.clone());
  }
  return networkResponse;
}

async function handleSameOriginStatic(request, event) {
  const cache = await caches.open(SW_SHELL_CACHE_NAME);
  const cached = await cache.match(request.url);
  const networkPromise = fetch(request)
    .then(async (response) => {
      if (isCacheableResponse(response)) {
        await cache.put(request.url, response.clone());
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    if (event && typeof event.waitUntil === 'function') {
      event.waitUntil(networkPromise);
    }
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) return networkResponse;
  return new Response('Offline', { status: 503 });
}

async function handleScientificApi(request, event) {
  const cache = await caches.open(SW_API_CACHE_NAME);
  const cached = await cache.match(request.url);

  const networkPromise = fetch(request)
    .then(async (response) => {
      if (isCacheableResponse(response)) {
        await putBoundedCache(
          SW_API_CACHE_NAME,
          request.url,
          response.clone(),
          SW_MAX_API_CACHE_ENTRIES,
        );
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    if (event && typeof event.waitUntil === 'function') {
      event.waitUntil(networkPromise);
    }
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) return networkResponse;
  return new Response(
    JSON.stringify({ error: 'offline', message: 'Network unavailable and not cached.' }),
    {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    },
  );
}

async function handleScientificMedia(request, event) {
  const cache = await caches.open(SW_MEDIA_CACHE_NAME);
  const cached = await cache.match(request.url);

  const revalidateCors = fetch(request.url, { mode: 'cors', credentials: 'omit' })
    .then(async (response) => {
      if (isCacheableResponse(response)) {
        await putBoundedCache(
          SW_MEDIA_CACHE_NAME,
          request.url,
          response.clone(),
          SW_MAX_MEDIA_CACHE_ENTRIES,
        );
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    if (event && typeof event.waitUntil === 'function') {
      event.waitUntil(revalidateCors);
    }
    return cached;
  }

  const corsResponse = await revalidateCors;
  if (corsResponse) {
    return corsResponse;
  }

  // Fallback to original request without caching opaque responses
  return fetch(request);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheAppShell().then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          selectStaleCacheNames(keys).map((staleKey) => caches.delete(staleKey)),
        ),
      )
      .then(() => self.clients.claim())
      .then(async () => {
        if (self.clients && typeof self.clients.matchAll === 'function') {
          const windowClients = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          });
          for (const client of windowClients) {
            if (client && typeof client.postMessage === 'function') {
              client.postMessage({ type: 'SW_ACTIVATED', buildId: SW_BUILD_ID });
            }
          }
        }
      }),
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'GET_BUILD_ID') {
    const payload = { type: 'SW_BUILD_ID', buildId: SW_BUILD_ID };
    if (event.ports && event.ports[0] && typeof event.ports[0].postMessage === 'function') {
      event.ports[0].postMessage(payload);
    } else if (event.source && typeof event.source.postMessage === 'function') {
      event.source.postMessage(payload);
    }
    return;
  }

  if (data.type === 'CLEAR_RUNTIME_CACHES') {
    const clearPromise = Promise.all([
      caches.delete(SW_API_CACHE_NAME),
      caches.delete(SW_MEDIA_CACHE_NAME),
    ]);
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(clearPromise);
    }
  }
});

self.addEventListener('fetch', (event) => {
  const route = classifyServiceWorkerRequest(event.request, self.location.origin);
  if (route === 'ignore') {
    return;
  }

  switch (route) {
    case 'navigation-shell':
      event.respondWith(handleNavigationShell(event.request));
      return;
    case 'same-origin-immutable-asset':
      event.respondWith(handleImmutableAsset(event.request));
      return;
    case 'same-origin-static':
      event.respondWith(handleSameOriginStatic(event.request, event));
      return;
    case 'scientific-api':
      event.respondWith(handleScientificApi(event.request, event));
      return;
    case 'scientific-media':
      event.respondWith(handleScientificMedia(event.request, event));
      return;
    default:
      return;
  }
});
