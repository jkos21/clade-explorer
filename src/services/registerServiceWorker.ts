import {
  isStampedBuildId,
  SW_API_CACHE_NAME,
  SW_MEDIA_CACHE_NAME,
} from './serviceWorkerPolicy.ts';

const MIN_UPDATE_CHECK_INTERVAL_MS = 15_000;
let isReloadingForUpdate = false;
let swListenersAttached = false;
let lastUpdateCheckAtMs = 0;

/**
 * Reads the build ID injected into `<meta name="clade-build-id" ...>` by Vite.
 */
export function getCurrentAppBuildId(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const meta = document.querySelector('meta[name="clade-build-id"]');
  const content = meta?.getAttribute('content')?.trim() ?? '';
  return content.length > 0 ? content : null;
}

function reloadIfBuildChanged(incomingBuildId: string | null | undefined): void {
  if (typeof window === 'undefined' || isReloadingForUpdate) {
    return;
  }
  const currentBuildId = getCurrentAppBuildId();
  if (
    isStampedBuildId(currentBuildId) &&
    isStampedBuildId(incomingBuildId) &&
    incomingBuildId !== currentBuildId
  ) {
    isReloadingForUpdate = true;
    window.location.reload();
  }
}

function queryControllerBuildId(controller: ServiceWorker): void {
  if (typeof MessageChannel === 'undefined') {
    return;
  }
  try {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (data && typeof data === 'object' && 'buildId' in data) {
        reloadIfBuildChanged((data as { buildId?: string | null }).buildId);
      }
      channel.port1.close();
    };
    controller.postMessage({ type: 'GET_BUILD_ID' }, [channel.port2]);
  } catch {
    // Ignore messaging errors when controller is detached
  }
}

function promptWaitingWorkerToActivate(registration: ServiceWorkerRegistration): void {
  try {
    registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    // Non-fatal
  }
}

/**
 * Registers the production offline Service Worker (`/sw.js`) with `updateViaCache: 'none'`,
 * triggers background update checks when returning to the foreground, auto-reloads only
 * when a newly activated SW serves a different build ID than the running bundle, and
 * exposes helpers to manually refresh or clear runtime scientific caches.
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

  if (!swListenersAttached) {
    swListenersAttached = true;
    navigator.serviceWorker.addEventListener('message', (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      const msg = data as { type?: string; buildId?: string | null };
      if (msg.type === 'SW_ACTIVATED' || msg.type === 'SW_BUILD_ID') {
        reloadIfBuildChanged(msg.buildId);
      }
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (navigator.serviceWorker.controller) {
        queryControllerBuildId(navigator.serviceWorker.controller);
      }
    });
  }

  const performRegistration = (): void => {
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((registration) => {
        if (registration.waiting) {
          promptWaitingWorkerToActivate(registration);
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              promptWaitingWorkerToActivate(registration);
            }
          });
        });

        const checkForSwUpdate = (): void => {
          const now = Date.now();
          if (now - lastUpdateCheckAtMs < MIN_UPDATE_CHECK_INTERVAL_MS) {
            return;
          }
          lastUpdateCheckAtMs = now;
          void registration.update().catch(() => {
            // Non-fatal: app continues normally offline
          });
        };

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForSwUpdate();
          }
        });
        window.addEventListener('pageshow', (event: PageTransitionEvent) => {
          if (event.persisted) {
            checkForSwUpdate();
          }
        });
        window.addEventListener('online', checkForSwUpdate);

        if (navigator.serviceWorker.controller) {
          queryControllerBuildId(navigator.serviceWorker.controller);
        }
      })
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

/**
 * Checks for a newer Service Worker build, promotes any waiting worker, and reloads
 * the app cleanly while preserving local bookmarks, discoveries, and absorbed cache.
 */
export async function refreshAppVersion(): Promise<void> {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration('/');
      if (registration) {
        await Promise.race([
          registration.update().catch(() => undefined),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
        ]);

        if (registration.waiting) {
          const activated = new Promise<void>((resolve) => {
            const timer = window.setTimeout(resolve, 350);
            navigator.serviceWorker.addEventListener(
              'controllerchange',
              () => {
                window.clearTimeout(timer);
                resolve();
              },
              { once: true },
            );
          });
          promptWaitingWorkerToActivate(registration);
          await activated;
        }
      }
    }
  } catch {
    // Non-fatal: proceed directly to reload
  }

  isReloadingForUpdate = true;
  window.location.reload();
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
