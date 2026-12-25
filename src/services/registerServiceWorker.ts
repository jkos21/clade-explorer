import {
  SW_API_CACHE_NAME,
  SW_MEDIA_CACHE_NAME,
} from './serviceWorkerPolicy.ts';

/**
 * Registers the production offline Service Worker (`/sw.js`) and exposes a safe
 * helper to clear runtime scientific API/media caches when the user resets cache.
 */
export function registerServiceWorker(): void {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !import.meta.env.PROD
  ) {
    return;
  }

  const performRegistration = (): void => {
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch(() => {
        // Non-fatal: app remains functional from network and curated offline seeds
      });
  };

  if (document.readyState === 'complete') {
    performRegistration();
  } else {
    window.addEventListener('load', performRegistration, { once: true });
  }
}

export async function clearServiceWorkerRuntimeCaches(): Promise<void> {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    if ('caches' in window && typeof window.caches.delete === 'function') {
      await Promise.all([
        window.caches.delete(SW_API_CACHE_NAME),
        window.caches.delete(SW_MEDIA_CACHE_NAME),
      ]);
    }
  } catch {
    // Ignore CacheStorage errors in restricted browser contexts
  }

  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'CLEAR_RUNTIME_CACHES',
      });
    }
  } catch {
    // Ignore messaging errors when controller is detached
  }
}
