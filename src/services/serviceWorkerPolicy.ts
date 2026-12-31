import type {
  ScientificApiHost,
  ScientificMediaHost,
} from './contracts.ts';
import {
  ALLOWED_SCIENTIFIC_API_HOSTS,
  ALLOWED_SCIENTIFIC_MEDIA_HOSTS,
} from './scientificApiClient.ts';

/**
 * Pure, testable Service Worker routing, caching, and eviction policy.
 * Mirrors `public/sw.js` exactly and stays free of DOM/SW globals so it runs
 * directly under Node `--experimental-strip-types`.
 */

export const SW_CACHE_VERSION = 'v2';
export const SW_UNSTAMPED_BUILD_ID = '__CLADE_SW_BUILD_ID__';
export const SW_AUTO_RELOAD_COOLDOWN_MS = 15_000;

export interface SwAutoReloadDecisionInput {
  readonly currentBuildId: string | null | undefined;
  readonly incomingBuildId: string | null | undefined;
  readonly isReloadingForUpdate: boolean;
  readonly lastReloadedBuildId?: string | null;
  readonly lastReloadAtMs?: number | null;
  readonly nowMs: number;
}

export function isStampedBuildId(buildId: string | null | undefined): buildId is string {
  return (
    typeof buildId === 'string' &&
    buildId.trim().length > 0 &&
    !buildId.trim().startsWith('__')
  );
}

/**
 * Pure loop-breaking guard for automatic Service Worker update reloads.
 * Never reloads when already reloading, when either build ID is unstamped or matching,
 * when we already reloaded for the same `incomingBuildId`, or within the cooldown window.
 */
export function shouldAutoReloadForBuildChange(
  input: SwAutoReloadDecisionInput,
): boolean {
  if (input.isReloadingForUpdate) {
    return false;
  }
  if (!isStampedBuildId(input.currentBuildId) || !isStampedBuildId(input.incomingBuildId)) {
    return false;
  }
  const currentTrimmed = input.currentBuildId.trim();
  const incomingTrimmed = input.incomingBuildId.trim();
  if (incomingTrimmed === currentTrimmed) {
    return false;
  }
  if ((input.lastReloadedBuildId?.trim() ?? '') === incomingTrimmed) {
    return false;
  }
  if (
    typeof input.lastReloadAtMs === 'number' &&
    Number.isFinite(input.lastReloadAtMs) &&
    input.nowMs - input.lastReloadAtMs < SW_AUTO_RELOAD_COOLDOWN_MS
  ) {
    return false;
  }
  return true;
}

export function resolveShellCacheName(buildId?: string | null): string {
  return isStampedBuildId(buildId)
    ? `clade-explorer-shell-${SW_CACHE_VERSION}-${buildId.trim()}`
    : `clade-explorer-shell-${SW_CACHE_VERSION}`;
}

export const SW_SHELL_CACHE_NAME = resolveShellCacheName();
export const SW_API_CACHE_NAME = `clade-explorer-sci-api-${SW_CACHE_VERSION}`;
export const SW_MEDIA_CACHE_NAME = `clade-explorer-sci-media-${SW_CACHE_VERSION}`;

export const SW_CURRENT_CACHES = [
  SW_SHELL_CACHE_NAME,
  SW_API_CACHE_NAME,
  SW_MEDIA_CACHE_NAME,
] as const;

export const SW_PRECACHE_SHELL_URLS = [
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
] as const;

export const SW_MAX_API_CACHE_ENTRIES = 120;
export const SW_MAX_MEDIA_CACHE_ENTRIES = 120;

export type SwRequestRoute =
  | 'ignore'
  | 'navigation-shell'
  | 'same-origin-immutable-asset'
  | 'same-origin-static'
  | 'scientific-api'
  | 'scientific-media';

export interface SwRequestDescriptor {
  readonly url: string;
  readonly method: string;
  readonly mode?: string;
  readonly destination?: string;
}

export interface SwResponseDescriptor {
  readonly status: number;
  readonly type: string;
}

export function classifyServiceWorkerRequest(
  input: SwRequestDescriptor,
  selfOrigin: string,
): SwRequestRoute {
  if (input.method.toUpperCase() !== 'GET') {
    return 'ignore';
  }

  let parsed: URL;
  try {
    parsed = new URL(input.url);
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
    if (input.mode === 'navigate' || input.destination === 'document') {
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

  if (ALLOWED_SCIENTIFIC_API_HOSTS.has(parsed.hostname as ScientificApiHost)) {
    return 'scientific-api';
  }

  if (ALLOWED_SCIENTIFIC_MEDIA_HOSTS.has(parsed.hostname as ScientificMediaHost)) {
    return 'scientific-media';
  }

  return 'ignore';
}

export function isCacheableResponse(response: SwResponseDescriptor): boolean {
  return (
    response.status === 200 &&
    (response.type === 'basic' ||
      response.type === 'cors' ||
      response.type === 'default')
  );
}

const HTML_ASSET_ATTR_REGEX = /(?:src|href)=["'](\/assets\/[^"'?#]+(?:\?[^"'#]*)?)["']/gi;

export function extractAssetUrlsFromHtml(html: string): string[] {
  const seen = new Set<string>();
  HTML_ASSET_ATTR_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = HTML_ASSET_ATTR_REGEX.exec(html)) !== null) {
    const assetPath = match[1];
    if (assetPath && assetPath.startsWith('/assets/')) {
      seen.add(assetPath);
    }
  }
  return Array.from(seen);
}

export function selectStaleCacheNames(
  existingCacheNames: readonly string[],
  activeCaches: readonly string[] = SW_CURRENT_CACHES,
): string[] {
  const active = new Set<string>(activeCaches);
  return existingCacheNames.filter(
    (name) => name.startsWith('clade-explorer-') && !active.has(name),
  );
}

export function computeCacheEvictionCount(
  currentCount: number,
  maxEntries: number,
): number {
  if (maxEntries <= 0) {
    return Math.max(0, currentCount);
  }
  return Math.max(0, currentCount - maxEntries);
}
