import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, test } from 'node:test';
import vm from 'node:vm';
import {
  ALLOWED_SCIENTIFIC_API_HOSTS,
  ALLOWED_SCIENTIFIC_HOSTS,
  ALLOWED_SCIENTIFIC_MEDIA_HOSTS,
} from '../src/services/scientificApiClient.ts';
import {
  SW_API_CACHE_NAME,
  SW_AUTO_RELOAD_COOLDOWN_MS,
  SW_CURRENT_CACHES,
  SW_MAX_API_CACHE_ENTRIES,
  SW_MEDIA_CACHE_NAME,
  SW_PRECACHE_SHELL_URLS,
  SW_SHELL_CACHE_NAME,
  SW_UNSTAMPED_BUILD_ID,
  classifyServiceWorkerRequest,
  computeCacheEvictionCount,
  extractAssetUrlsFromHtml,
  isCacheableResponse,
  isStampedBuildId,
  resolveShellCacheName,
  selectStaleCacheNames,
  shouldAutoReloadForBuildChange,
} from '../src/services/serviceWorkerPolicy.ts';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const PUBLIC_DIR = resolve(ROOT_DIR, 'public');
const APP_ORIGIN = 'https://clade.kosterman.com';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = readFileSync(filePath);
  assert.ok(buf.length >= 24, `PNG too small: ${filePath}`);
  assert.deepEqual(
    buf.subarray(0, 8),
    PNG_SIGNATURE,
    `Invalid PNG signature: ${filePath}`,
  );
  assert.equal(
    buf.subarray(12, 16).toString('ascii'),
    'IHDR',
    `Missing IHDR chunk: ${filePath}`,
  );
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface ManifestShortcut {
  name: string;
  url: string;
  icons?: ManifestIcon[];
}

interface WebAppManifest {
  id?: string;
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
  shortcuts?: ManifestShortcut[];
}

describe('PWA Manifest, Icons & HTML Metadata', () => {
  test('manifest.webmanifest is valid and every referenced icon exists with matching dimensions', () => {
    const manifestPath = resolve(PUBLIC_DIR, 'manifest.webmanifest');
    assert.ok(existsSync(manifestPath), 'public/manifest.webmanifest must exist');

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as WebAppManifest;
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, '/');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.background_color, '#0B1410');
    assert.equal(manifest.theme_color, '#0B1410');
    assert.ok(manifest.icons.length >= 3);
    assert.ok(
      manifest.icons.some((icon) => icon.purpose === 'maskable'),
      'Manifest must declare a maskable icon',
    );

    const allIcons: ManifestIcon[] = [
      ...manifest.icons,
      ...(manifest.shortcuts ?? []).flatMap((shortcut) => shortcut.icons ?? []),
    ];

    for (const icon of allIcons) {
      assert.ok(icon.src.startsWith('/'), `Icon src must be root-relative: ${icon.src}`);
      const diskPath = resolve(PUBLIC_DIR, icon.src.slice(1));
      assert.ok(existsSync(diskPath), `Missing icon file: ${icon.src}`);

      if (icon.type === 'image/png') {
        const { width, height } = readPngDimensions(diskPath);
        assert.equal(`${width}x${height}`, icon.sizes, `Dimension mismatch for ${icon.src}`);
      } else if (icon.type === 'image/svg+xml') {
        const svgText = readFileSync(diskPath, 'utf8');
        assert.ok(svgText.includes('<svg'), `Invalid SVG icon: ${icon.src}`);
      }
    }

    const appleDims = readPngDimensions(resolve(PUBLIC_DIR, 'apple-touch-icon.png'));
    assert.deepEqual(appleDims, { width: 180, height: 180 });
    assert.ok(readFileSync(resolve(PUBLIC_DIR, 'favicon.svg'), 'utf8').includes('<svg'));
  });

  test('index.html wires manifest, icons, safe-area viewport, and strict 14-host CSP', () => {
    const html = readFileSync(resolve(ROOT_DIR, 'index.html'), 'utf8');
    assert.ok(html.includes('href="/manifest.webmanifest"'));
    assert.ok(html.includes('href="/apple-touch-icon.png"'));
    assert.ok(html.includes('href="/favicon.svg"'));
    assert.ok(html.includes('src="/boot-guard.js"'));
    assert.ok(html.includes('#app:empty::before'));
    assert.ok(existsSync(resolve(PUBLIC_DIR, 'boot-guard.js')), 'public/boot-guard.js must exist');
    assert.ok(SW_PRECACHE_SHELL_URLS.includes('/boot-guard.js'), 'SW must precache /boot-guard.js');
    assert.ok(html.includes('viewport-fit=cover'));
    assert.ok(html.includes('name="theme-color"'));
    assert.ok(html.includes("manifest-src 'self'"));
    assert.ok(html.includes("worker-src 'self' blob:"));

    const cspMatch = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
    assert.ok(cspMatch?.[1], 'CSP meta tag must exist');
    assert.ok(!cspMatch[1].includes('*'), 'CSP must never contain wildcard *');
    for (const host of ALLOWED_SCIENTIFIC_HOSTS) {
      assert.ok(cspMatch[1].includes(`https://${host}`), `CSP connect-src missing ${host}`);
    }
  });
});

describe('Service Worker Policy Helpers', () => {
  test('classifies all 6 request routes strictly against same-origin and 14-host allowlist', () => {
    assert.equal(
      classifyServiceWorkerRequest(
        { url: `${APP_ORIGIN}/?mode=journeys`, method: 'GET', mode: 'navigate' },
        APP_ORIGIN,
      ),
      'navigation-shell',
    );
    assert.equal(
      classifyServiceWorkerRequest(
        { url: `${APP_ORIGIN}/assets/index-abc123.js`, method: 'GET' },
        APP_ORIGIN,
      ),
      'same-origin-immutable-asset',
    );
    assert.equal(
      classifyServiceWorkerRequest(
        { url: `${APP_ORIGIN}/manifest.webmanifest`, method: 'GET' },
        APP_ORIGIN,
      ),
      'same-origin-static',
    );
    assert.equal(
      classifyServiceWorkerRequest({ url: `${APP_ORIGIN}/sw.js`, method: 'GET' }, APP_ORIGIN),
      'ignore',
    );
    assert.equal(
      classifyServiceWorkerRequest(
        { url: `${APP_ORIGIN}/_feature/paleomap`, method: 'GET' },
        APP_ORIGIN,
      ),
      'ignore',
    );

    for (const apiHost of ALLOWED_SCIENTIFIC_API_HOSTS) {
      assert.equal(
        classifyServiceWorkerRequest(
          { url: `https://${apiHost}/test?q=homo`, method: 'GET' },
          APP_ORIGIN,
        ),
        'scientific-api',
      );
    }

    for (const mediaHost of ALLOWED_SCIENTIFIC_MEDIA_HOSTS) {
      assert.equal(
        classifyServiceWorkerRequest(
          { url: `https://${mediaHost}/thumb.jpg`, method: 'GET' },
          APP_ORIGIN,
        ),
        'scientific-media',
      );
    }

    // Rejected non-allowlisted hosts, non-GET methods, insecure schemes, credentials, custom ports
    assert.equal(
      classifyServiceWorkerRequest(
        { url: 'https://images.unsplash.com/photo-123', method: 'GET' },
        APP_ORIGIN,
      ),
      'ignore',
    );
    assert.equal(
      classifyServiceWorkerRequest(
        { url: 'https://evil.example.com/api', method: 'GET' },
        APP_ORIGIN,
      ),
      'ignore',
    );
    assert.equal(
      classifyServiceWorkerRequest(
        { url: 'https://api.opentreeoflife.org/v3/tree_of_life/mrca', method: 'POST' },
        APP_ORIGIN,
      ),
      'ignore',
    );
    assert.equal(
      classifyServiceWorkerRequest(
        { url: 'http://api.gbif.org/v1/species/match', method: 'GET' },
        APP_ORIGIN,
      ),
      'ignore',
    );
    assert.equal(
      classifyServiceWorkerRequest(
        { url: 'https://api.gbif.org:8443/v1/species/match', method: 'GET' },
        APP_ORIGIN,
      ),
      'ignore',
    );
    assert.equal(
      classifyServiceWorkerRequest(
        { url: 'https://user:pass@api.gbif.org/v1/species/match', method: 'GET' },
        APP_ORIGIN,
      ),
      'ignore',
    );
  });

  test('isCacheableResponse accepts only 200 basic/cors/default responses', () => {
    assert.equal(isCacheableResponse({ status: 200, type: 'basic' }), true);
    assert.equal(isCacheableResponse({ status: 200, type: 'cors' }), true);
    assert.equal(isCacheableResponse({ status: 200, type: 'default' }), true);
    assert.equal(isCacheableResponse({ status: 0, type: 'opaque' }), false);
    assert.equal(isCacheableResponse({ status: 200, type: 'opaque' }), false);
    assert.equal(isCacheableResponse({ status: 200, type: 'opaqueredirect' }), false);
    assert.equal(isCacheableResponse({ status: 404, type: 'cors' }), false);
    assert.equal(isCacheableResponse({ status: 500, type: 'basic' }), false);
  });

  test('extractAssetUrlsFromHtml, selectStaleCacheNames, and computeCacheEvictionCount work cleanly', () => {
    const html = `
      <script type="module" src="/assets/index-D1a2B3.js"></script>
      <link rel="stylesheet" href="/assets/index-C4d5E6.css" />
      <link rel="stylesheet" href="/assets/index-C4d5E6.css" />
      <link rel="manifest" href="/manifest.webmanifest" />
    `;
    assert.deepEqual(extractAssetUrlsFromHtml(html), [
      '/assets/index-D1a2B3.js',
      '/assets/index-C4d5E6.css',
    ]);

    assert.deepEqual(
      selectStaleCacheNames([
        SW_SHELL_CACHE_NAME,
        'clade-explorer-shell-v0',
        'clade-explorer-old',
        'unrelated-cache-v1',
      ]),
      ['clade-explorer-shell-v0', 'clade-explorer-old'],
    );
    assert.equal(isStampedBuildId(SW_UNSTAMPED_BUILD_ID), false);
    assert.equal(isStampedBuildId(''), false);
    assert.equal(isStampedBuildId('a1b2c3d4e5f6'), true);
    assert.equal(resolveShellCacheName(SW_UNSTAMPED_BUILD_ID), 'clade-explorer-shell-v2');
    assert.equal(resolveShellCacheName('a1b2c3d4e5f6'), 'clade-explorer-shell-v2-a1b2c3d4e5f6');
    assert.deepEqual(
      selectStaleCacheNames(
        [
          'clade-explorer-shell-v2-a1b2c3d4e5f6',
          'clade-explorer-shell-v2-oldhash',
          'clade-explorer-shell-v1',
          'clade-explorer-sci-api-v1',
          SW_API_CACHE_NAME,
          SW_MEDIA_CACHE_NAME,
        ],
        ['clade-explorer-shell-v2-a1b2c3d4e5f6', SW_API_CACHE_NAME, SW_MEDIA_CACHE_NAME],
      ),
      [
        'clade-explorer-shell-v2-oldhash',
        'clade-explorer-shell-v1',
        'clade-explorer-sci-api-v1',
      ],
    );
    assert.equal(SW_CURRENT_CACHES.length, 3);
    assert.equal(computeCacheEvictionCount(125, 120), 5);
    assert.equal(computeCacheEvictionCount(120, 120), 0);
    assert.equal(computeCacheEvictionCount(10, 120), 0);
  });
});

interface MockResponse {
  status: number;
  type: string;
  bodyText: string;
  headers: Record<string, string>;
  clone(): MockResponse;
  text(): Promise<string>;
}

function makeMockResponse(
  bodyText: string,
  status = 200,
  type = 'basic',
  headers: Record<string, string> = {},
): MockResponse {
  return {
    status,
    type,
    bodyText,
    headers,
    clone() {
      return makeMockResponse(this.bodyText, this.status, this.type, { ...this.headers });
    },
    async text() {
      return this.bodyText;
    },
  };
}

function createSwHarness(options?: { buildId?: string }) {
  const store = new Map<string, Map<string, MockResponse>>();
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const clientMessages: unknown[] = [];
  let skipWaitingCalled = false;
  let clientsClaimCalled = false;

  const normalizeKey = (input: string | { url: string }): string => {
    const raw = typeof input === 'string' ? input : input.url;
    if (raw.startsWith('/')) {
      return `${APP_ORIGIN}${raw}`;
    }
    return raw;
  };

  const makeCache = (name: string) => ({
    async match(key: string | { url: string }) {
      const bucket = store.get(name);
      if (!bucket) return undefined;
      return bucket.get(normalizeKey(key));
    },
    async put(key: string | { url: string }, value: MockResponse) {
      let bucket = store.get(name);
      if (!bucket) {
        bucket = new Map();
        store.set(name, bucket);
      }
      const k = normalizeKey(key);
      if (bucket.has(k)) bucket.delete(k);
      bucket.set(k, value);
    },
    async keys() {
      const bucket = store.get(name);
      if (!bucket) return [];
      return Array.from(bucket.keys());
    },
    async delete(key: string | { url: string }) {
      const bucket = store.get(name);
      if (!bucket) return false;
      return bucket.delete(normalizeKey(key));
    },
  });

  const caches = {
    async open(name: string) {
      if (!store.has(name)) {
        store.set(name, new Map());
      }
      return makeCache(name);
    },
    async keys() {
      return Array.from(store.keys());
    },
    async delete(name: string) {
      return store.delete(name);
    },
  };

  let fetchImpl: (
    input: string | { url: string },
    init?: RequestInit,
  ) => Promise<MockResponse> = async () => makeMockResponse('not mocked', 404, 'basic');

  const selfObj = {
    location: { origin: APP_ORIGIN },
    addEventListener(type: string, handler: (event: unknown) => void) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    skipWaiting() {
      skipWaitingCalled = true;
      return Promise.resolve();
    },
    clients: {
      claim() {
        clientsClaimCalled = true;
        return Promise.resolve();
      },
      async matchAll() {
        return [
          {
            postMessage(msg: unknown) {
              clientMessages.push(msg);
            },
          },
        ];
      },
    },
  };

  const context = vm.createContext({
    self: selfObj,
    caches,
    URL,
    Set,
    Map,
    Promise,
    JSON,
    Math,
    Response: function MockResponseCtor(
      body: string,
      init?: { status?: number; headers?: Record<string, string> },
    ) {
      return makeMockResponse(body, init?.status ?? 200, 'default', init?.headers ?? {});
    },
    fetch: (input: string | { url: string }, init?: RequestInit) => fetchImpl(input, init),
  });

  const rawSwSource = readFileSync(resolve(PUBLIC_DIR, 'sw.js'), 'utf8');
  const swSource = options?.buildId
    ? rawSwSource.replaceAll(SW_UNSTAMPED_BUILD_ID, options.buildId)
    : rawSwSource;
  vm.runInContext(swSource, context, { filename: 'public/sw.js' });

  return {
    store,
    caches,
    swSource,
    clientMessages,
    setFetchImpl(
      fn: (input: string | { url: string }, init?: RequestInit) => Promise<MockResponse>,
    ) {
      fetchImpl = fn;
    },
    async dispatchLifecycle(type: 'install' | 'activate') {
      const promises: Promise<unknown>[] = [];
      for (const handler of listeners.get(type) ?? []) {
        handler({
          waitUntil(p: Promise<unknown>) {
            promises.push(p);
          },
        });
      }
      await Promise.all(promises);
    },
    async dispatchMessage(
      data: unknown,
      ports: Array<{ postMessage: (msg: unknown) => void }> = [],
    ) {
      const promises: Promise<unknown>[] = [];
      for (const handler of listeners.get('message') ?? []) {
        handler({
          data,
          ports,
          waitUntil(p: Promise<unknown>) {
            promises.push(p);
          },
        });
      }
      await Promise.all(promises);
    },
    async dispatchFetch(request: {
      url: string;
      method: string;
      mode?: string;
      destination?: string;
    }): Promise<{ intercepted: boolean; response?: MockResponse }> {
      let responsePromise: Promise<MockResponse> | null = null;
      const background: Promise<unknown>[] = [];
      for (const handler of listeners.get('fetch') ?? []) {
        handler({
          request,
          respondWith(p: Promise<MockResponse>) {
            responsePromise = p;
          },
          waitUntil(p: Promise<unknown>) {
            background.push(p);
          },
        });
      }
      if (!responsePromise) {
        return { intercepted: false };
      }
      const response = await responsePromise;
      await Promise.all(background);
      return { intercepted: true, response };
    },
    get skipWaitingCalled() {
      return skipWaitingCalled;
    },
    get clientsClaimCalled() {
      return clientsClaimCalled;
    },
  };
}

describe('public/sw.js Runtime Integration (VM)', () => {
  test('declares exact 1-to-1 parity with ALLOWED_SCIENTIFIC_API_HOSTS and ALLOWED_SCIENTIFIC_MEDIA_HOSTS', () => {
    const swSource = readFileSync(resolve(PUBLIC_DIR, 'sw.js'), 'utf8');
    const apiMatch = swSource.match(/const ALLOWED_SCIENTIFIC_API_HOSTS = new Set\(\[([\s\S]*?)\]\);/);
    const mediaMatch = swSource.match(/const ALLOWED_SCIENTIFIC_MEDIA_HOSTS = new Set\(\[([\s\S]*?)\]\);/);
    assert.ok(apiMatch?.[1], 'sw.js must define ALLOWED_SCIENTIFIC_API_HOSTS');
    assert.ok(mediaMatch?.[1], 'sw.js must define ALLOWED_SCIENTIFIC_MEDIA_HOSTS');

    const parseHosts = (block: string) =>
      Array.from(block.matchAll(/'([^']+)'/g), (m) => m[1]);

    assert.deepEqual(
      new Set(parseHosts(apiMatch[1])),
      ALLOWED_SCIENTIFIC_API_HOSTS,
    );
    assert.deepEqual(
      new Set(parseHosts(mediaMatch[1])),
      ALLOWED_SCIENTIFIC_MEDIA_HOSTS,
    );
  });

  test('precaches shell + hashed assets, prunes stale caches, serves offline navigation, bounds API cache, and clears runtime caches', async () => {
    const harness = createSwHarness();
    const indexHtml =
      '<!doctype html><html><head><link rel="stylesheet" href="/assets/index-abc123.css"></head><body><script type="module" src="/assets/index-abc123.js"></script></body></html>';

    harness.setFetchImpl(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url === '/index.html' || url === '/') {
        return makeMockResponse(indexHtml, 200, 'basic');
      }
      if (url.endsWith('.js') || url.endsWith('.css') || url.endsWith('.png') || url.endsWith('.svg') || url.endsWith('.webmanifest')) {
        return makeMockResponse(`asset:${url}`, 200, 'basic');
      }
      throw new Error(`Unexpected install fetch: ${url}`);
    });

    await harness.dispatchLifecycle('install');
    assert.equal(harness.skipWaitingCalled, true);

    const shellBucket = harness.store.get(SW_SHELL_CACHE_NAME);
    assert.ok(shellBucket, 'Shell cache must be created');
    assert.ok(shellBucket.has(`${APP_ORIGIN}/index.html`));
    assert.ok(shellBucket.has(`${APP_ORIGIN}/manifest.webmanifest`));
    assert.ok(shellBucket.has(`${APP_ORIGIN}/assets/index-abc123.js`));
    assert.ok(shellBucket.has(`${APP_ORIGIN}/assets/index-abc123.css`));

    // Seed stale cache and verify activate removes it
    harness.store.set('clade-explorer-shell-v0', new Map([['old', makeMockResponse('old')]]));
    await harness.dispatchLifecycle('activate');
    assert.equal(harness.clientsClaimCalled, true);
    assert.equal(harness.store.has('clade-explorer-shell-v0'), false);

    // Offline navigation falls back to cached /index.html
    harness.setFetchImpl(async () => {
      throw new Error('offline');
    });
    const navResult = await harness.dispatchFetch({
      url: `${APP_ORIGIN}/?mode=journeys`,
      method: 'GET',
      mode: 'navigate',
    });
    assert.equal(navResult.intercepted, true);
    assert.equal(navResult.response?.status, 200);
    assert.equal(navResult.response?.bodyText, indexHtml);

    // Non-200 navigation responses (e.g., 403 / 503) also fall back to cached /index.html
    harness.setFetchImpl(async () => makeMockResponse('denied', 403, 'basic'));
    const deniedNav = await harness.dispatchFetch({
      url: `${APP_ORIGIN}/?mode=explore`,
      method: 'GET',
      mode: 'navigate',
    });
    assert.equal(deniedNav.intercepted, true);
    assert.equal(deniedNav.response?.status, 200);
    assert.equal(deniedNav.response?.bodyText, indexHtml);

    harness.setFetchImpl(async () => makeMockResponse('unavailable', 503, 'basic'));
    const errorNav = await harness.dispatchFetch({
      url: `${APP_ORIGIN}/?mode=game`,
      method: 'GET',
      mode: 'navigate',
    });
    assert.equal(errorNav.intercepted, true);
    assert.equal(errorNav.response?.status, 200);
    assert.equal(errorNav.response?.bodyText, indexHtml);

    // Non-allowlisted host is ignored
    const blockedResult = await harness.dispatchFetch({
      url: 'https://images.unsplash.com/photo-999',
      method: 'GET',
    });
    assert.equal(blockedResult.intercepted, false);

    // Scientific API non-200 response is NOT cached
    const apiErrUrl = 'https://api.gbif.org/v1/species/match?name=fail';
    harness.setFetchImpl(async () => makeMockResponse('error', 500, 'cors'));
    const errRes = await harness.dispatchFetch({ url: apiErrUrl, method: 'GET' });
    assert.equal(errRes.response?.status, 500);
    assert.equal(harness.store.get(SW_API_CACHE_NAME)?.has(apiErrUrl) ?? false, false);

    // Scientific API 200 response is cached and SWR revalidates
    const apiUrl = 'https://api.gbif.org/v1/species/match?name=homo';
    harness.setFetchImpl(async () => makeMockResponse('{"v":1}', 200, 'cors'));
    const firstApi = await harness.dispatchFetch({ url: apiUrl, method: 'GET' });
    assert.equal(firstApi.response?.bodyText, '{"v":1}');

    harness.setFetchImpl(async () => makeMockResponse('{"v":2}', 200, 'cors'));
    const secondApi = await harness.dispatchFetch({ url: apiUrl, method: 'GET' });
    // SWR serves cached v1 immediately while updating cache to v2
    assert.equal(secondApi.response?.bodyText, '{"v":1}');
    assert.equal(harness.store.get(SW_API_CACHE_NAME)?.get(apiUrl)?.bodyText, '{"v":2}');

    // Bounded eviction caps API cache at SW_MAX_API_CACHE_ENTRIES (120)
    const apiBucket = harness.store.get(SW_API_CACHE_NAME)!;
    for (let i = 0; i < SW_MAX_API_CACHE_ENTRIES + 5; i += 1) {
      apiBucket.set(`https://api.gbif.org/v1/species/${i}`, makeMockResponse(`{${i}}`, 200, 'cors'));
    }
    const extraUrl = 'https://api.gbif.org/v1/species/final';
    harness.setFetchImpl(async () => makeMockResponse('{"final":true}', 200, 'cors'));
    await harness.dispatchFetch({ url: extraUrl, method: 'GET' });
    assert.equal(apiBucket.size, SW_MAX_API_CACHE_ENTRIES);
    assert.ok(apiBucket.has(extraUrl));

    // CLEAR_RUNTIME_CACHES deletes API and media caches while preserving shell cache
    harness.store.set(SW_MEDIA_CACHE_NAME, new Map([['https://upload.wikimedia.org/a.jpg', makeMockResponse('img', 200, 'cors')]]));
    await harness.dispatchMessage({ type: 'CLEAR_RUNTIME_CACHES' });
    assert.equal(harness.store.has(SW_API_CACHE_NAME), false);
    assert.equal(harness.store.has(SW_MEDIA_CACHE_NAME), false);
    assert.equal(harness.store.has(SW_SHELL_CACHE_NAME), true);
  });

  test('build-stamped SW revalidates navigations with no-cache, reports buildId, and prunes old shell caches', async () => {
    const stampedId = 'f00dbabe1234';
    const harness = createSwHarness({ buildId: stampedId });
    const stampedShell = resolveShellCacheName(stampedId);
    const navInits: Array<RequestInit | undefined> = [];

    harness.setFetchImpl(async (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.startsWith(`${APP_ORIGIN}/`) || url === '/index.html' || url === '/') {
        navInits.push(init);
        return makeMockResponse('<!doctype html><html><body>new</body></html>', 200, 'basic');
      }
      return makeMockResponse('ok', 200, 'basic');
    });

    await harness.dispatchLifecycle('install');
    assert.ok(harness.store.has(stampedShell));

    // Seed old build-stamped shell, unstamped v2 shell, and active v2 API cache
    harness.store.set('clade-explorer-shell-v2-oldbuild0000', new Map([['old', makeMockResponse('old')]]));
    harness.store.set('clade-explorer-shell-v2', new Map([['old', makeMockResponse('old')]]));
    harness.store.set(SW_API_CACHE_NAME, new Map([['https://api.gbif.org/v1/species/1', makeMockResponse('{}', 200, 'cors')]]));

    await harness.dispatchLifecycle('activate');
    assert.equal(harness.store.has('clade-explorer-shell-v2-oldbuild0000'), false);
    assert.equal(harness.store.has('clade-explorer-shell-v2'), false);
    assert.equal(harness.store.has(stampedShell), true);
    assert.equal(harness.store.has(SW_API_CACHE_NAME), true);
    assert.deepEqual(JSON.parse(JSON.stringify(harness.clientMessages)), [
      { type: 'SW_ACTIVATED', buildId: stampedId },
    ]);

    // GET_BUILD_ID responds over ports[0]
    const replies: unknown[] = [];
    await harness.dispatchMessage({ type: 'GET_BUILD_ID' }, [
      { postMessage: (msg) => replies.push(msg) },
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(replies)), [
      { type: 'SW_BUILD_ID', buildId: stampedId },
    ]);

    // Navigation requests force cache: 'no-cache'
    navInits.length = 0;
    const navResult = await harness.dispatchFetch({
      url: `${APP_ORIGIN}/?taxon=homo-sapiens`,
      method: 'GET',
      mode: 'navigate',
    });
    assert.equal(navResult.intercepted, true);
    assert.equal(navResult.response?.bodyText, '<!doctype html><html><body>new</body></html>');
    assert.equal(navInits[0]?.cache, 'no-cache');
  });

  test('shouldAutoReloadForBuildChange enforces one-shot build guard and cooldown', () => {
    const baseNow = 1_700_000_000_000;

    // Matching build ID never reloads
    assert.equal(
      shouldAutoReloadForBuildChange({
        currentBuildId: 'aaa111bbb222',
        incomingBuildId: 'aaa111bbb222',
        isReloadingForUpdate: false,
        nowMs: baseNow,
      }),
      false,
    );

    // Different stamped build ID reloads once
    assert.equal(
      shouldAutoReloadForBuildChange({
        currentBuildId: 'aaa111bbb222',
        incomingBuildId: 'ccc333ddd444',
        isReloadingForUpdate: false,
        nowMs: baseNow,
      }),
      true,
    );

    // Already reloading in current document blocks reload
    assert.equal(
      shouldAutoReloadForBuildChange({
        currentBuildId: 'aaa111bbb222',
        incomingBuildId: 'ccc333ddd444',
        isReloadingForUpdate: true,
        nowMs: baseNow,
      }),
      false,
    );

    // Same incomingBuildId already reloaded blocks loop even after cooldown
    assert.equal(
      shouldAutoReloadForBuildChange({
        currentBuildId: 'aaa111bbb222',
        incomingBuildId: 'ccc333ddd444',
        isReloadingForUpdate: false,
        lastReloadedBuildId: 'ccc333ddd444',
        lastReloadAtMs: baseNow - SW_AUTO_RELOAD_COOLDOWN_MS - 10_000,
        nowMs: baseNow,
      }),
      false,
    );

    // Different build ID within cooldown window is suppressed
    assert.equal(
      shouldAutoReloadForBuildChange({
        currentBuildId: 'aaa111bbb222',
        incomingBuildId: 'eee555fff666',
        isReloadingForUpdate: false,
        lastReloadedBuildId: 'ccc333ddd444',
        lastReloadAtMs: baseNow - SW_AUTO_RELOAD_COOLDOWN_MS + 1,
        nowMs: baseNow,
      }),
      false,
    );

    // Different build ID after cooldown expires is allowed
    assert.equal(
      shouldAutoReloadForBuildChange({
        currentBuildId: 'aaa111bbb222',
        incomingBuildId: 'eee555fff666',
        isReloadingForUpdate: false,
        lastReloadedBuildId: 'ccc333ddd444',
        lastReloadAtMs: baseNow - SW_AUTO_RELOAD_COOLDOWN_MS,
        nowMs: baseNow,
      }),
      true,
    );

    // Unstamped placeholder build ID never triggers reload
    assert.equal(
      shouldAutoReloadForBuildChange({
        currentBuildId: SW_UNSTAMPED_BUILD_ID,
        incomingBuildId: 'ccc333ddd444',
        isReloadingForUpdate: false,
        nowMs: baseNow,
      }),
      false,
    );
    assert.equal(
      shouldAutoReloadForBuildChange({
        currentBuildId: 'aaa111bbb222',
        incomingBuildId: SW_UNSTAMPED_BUILD_ID,
        isReloadingForUpdate: false,
        nowMs: baseNow,
      }),
      false,
    );
  });

  test('registerServiceWorker does not eagerly query old controller build ID on registration', () => {
    const src = readFileSync(
      resolve(ROOT_DIR, 'src/services/registerServiceWorker.ts'),
      'utf8',
    );
    assert.ok(
      src.includes('shouldAutoReloadForBuildChange'),
      'registerServiceWorker must delegate auto-reload gating to shouldAutoReloadForBuildChange',
    );
    assert.ok(
      src.includes('hasObservedWorkerUpdate'),
      'registerServiceWorker must track whether a worker update was actually observed',
    );
    // Ensure queryControllerBuildId is only called inside the gated controllerchange handler
    const calls = src.replace('function queryControllerBuildId(', '').match(/queryControllerBuildId\(/g) ?? [];
    assert.equal(
      calls.length,
      1,
      'queryControllerBuildId should only be invoked from the gated controllerchange handler',
    );
    assert.ok(
      src.includes('if (hasObservedWorkerUpdate && navigator.serviceWorker.controller)'),
      'controllerchange must gate queryControllerBuildId on hasObservedWorkerUpdate',
    );
  });
});
