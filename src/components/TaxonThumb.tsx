import { useEffect, useRef, useState } from 'react';
import { getOfflineFallbackThumbnail } from '../data/taxonSilhouettes.ts';
import { CANONICAL_CLADES } from '../data/canonicalSplits.ts';
import { getTaxonTemporalStatus, type TemporalContext } from '../domain/geochronology.ts';
import { getAncestorIds } from '../domain/phylogeny.ts';
import {
  fetchWikimediaBatchThumbnails,
  getImmediateTaxonThumbnail,
  hasResolvedTaxonThumbnail,
  resolveTaxonThumbnail,
} from '../services/thumbnailService.ts';
import type { CladeNode, TaxonMediaThumbnail } from '../types/lineage.ts';
import { getImgClassForThumb, getSourceBadgeText } from '../views/taxonThumb.ts';

type ThumbListener = (media: TaxonMediaThumbnail) => void;

const thumbListeners = new Map<string, Set<ThumbListener>>();
const pendingHydrationIds = new Set<string>();
let hydrationTimerId: ReturnType<typeof setTimeout> | null = null;
let sharedObserver: IntersectionObserver | null = null;
let prewarmScheduled = false;

export function notifyTaxonThumbnailHydrated(cladeId: string, media: TaxonMediaThumbnail): void {
  const listeners = thumbListeners.get(cladeId);
  if (!listeners || listeners.size === 0) return;

  const preload = new Image();
  preload.decoding = 'async';
  preload.onload = () => {
    thumbListeners.get(cladeId)?.forEach((cb) => cb(media));
  };
  preload.onerror = () => {
    thumbListeners.get(cladeId)?.forEach((cb) => cb(media));
  };
  preload.src = media.imageUrl;
}

async function flushPendingThumbnailHydration(): Promise<void> {
  hydrationTimerId = null;
  if (pendingHydrationIds.size === 0) return;

  const ids = Array.from(pendingHydrationIds);
  pendingHydrationIds.clear();

  const nodes = ids
    .map((id) => CANONICAL_CLADES[id])
    .filter((n): n is CladeNode => Boolean(n));
  if (nodes.length === 0) return;

  try {
    const batchResolved = await fetchWikimediaBatchThumbnails(nodes, 160);
    for (const [id, thumb] of batchResolved.entries()) {
      notifyTaxonThumbnailHydrated(id, thumb);
    }

    const missedNodes = nodes.filter((n) => !batchResolved.has(n.id)).slice(0, 3);
    for (const missed of missedNodes) {
      const resolved = await resolveTaxonThumbnail(missed, getAncestorIds(missed.id));
      notifyTaxonThumbnailHydrated(missed.id, resolved);
    }
  } catch {
    // Offline fallback SVG silhouettes remain in place seamlessly
  }
}

export function queueTaxonForHydration(cladeId: string): void {
  if (hasResolvedTaxonThumbnail(cladeId)) return;
  pendingHydrationIds.add(cladeId);
  if (!hydrationTimerId) {
    hydrationTimerId = setTimeout(() => {
      void flushPendingThumbnailHydration();
    }, 45);
  }
}

function getSharedThumbnailObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLImageElement;
            const cladeId = target.dataset.taxonThumbId;
            sharedObserver?.unobserve(target);
            if (cladeId) {
              queueTaxonForHydration(cladeId);
            }
          }
        }
      },
      { rootMargin: '180px 0px' },
    );
  }
  return sharedObserver;
}

export function scheduleThumbnailPrewarm(): void {
  if (prewarmScheduled) return;
  prewarmScheduled = true;
  setTimeout(() => {
    const remaining = Object.values(CANONICAL_CLADES).filter(
      (n) => !hasResolvedTaxonThumbnail(n.id),
    );
    if (remaining.length > 0) {
      void fetchWikimediaBatchThumbnails(remaining, 160).then((batchMap) => {
        for (const [id, thumb] of batchMap.entries()) {
          notifyTaxonThumbnailHydrated(id, thumb);
        }
      });
    }
  }, 900);
}

export interface TaxonThumbProps {
  node: CladeNode;
  ctx: TemporalContext;
  variant?: 'tile' | 'hero' | 'split';
}

export function TaxonThumb({ node, ctx, variant = 'tile' }: TaxonThumbProps) {
  const ancestorIds = getAncestorIds(node.id);
  const fallback = getOfflineFallbackThumbnail(node, ancestorIds);
  const [thumb, setThumb] = useState<TaxonMediaThumbnail>(() =>
    getImmediateTaxonThumbnail(node, ancestorIds),
  );
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setThumb(getImmediateTaxonThumbnail(node, getAncestorIds(node.id)));

    const listener: ThumbListener = (updated) => {
      setThumb(updated);
    };
    let setForId = thumbListeners.get(node.id);
    if (!setForId) {
      setForId = new Set();
      thumbListeners.set(node.id, setForId);
    }
    setForId.add(listener);

    const imgEl = imgRef.current;
    const observer = getSharedThumbnailObserver();
    if (!hasResolvedTaxonThumbnail(node.id)) {
      if (observer && imgEl) {
        observer.observe(imgEl);
      } else {
        queueTaxonForHydration(node.id);
      }
    }
    scheduleThumbnailPrewarm();

    return () => {
      setForId?.delete(listener);
      if (observer && imgEl) {
        observer.unobserve(imgEl);
      }
    };
  }, [node]);

  const temporal = getTaxonTemporalStatus(node, ctx);
  const needsHydration = !hasResolvedTaxonThumbnail(node.id);
  const sizePx = variant === 'hero' ? 76 : variant === 'split' ? 56 : 44;
  const baseFrameClass =
    variant === 'hero'
      ? 'taxon-thumb-frame hero-thumb'
      : variant === 'split'
        ? 'taxon-thumb-frame split-thumb'
        : 'taxon-thumb-frame';
  const frameClass = `${baseFrameClass} temporal-${temporal.status}`;
  const badgeText = getSourceBadgeText(thumb);
  const badgeClass =
    thumb.source === 'WikimediaCommons' ? 'taxon-thumb-badge is-photo' : 'taxon-thumb-badge';
  const tooltip = `${temporal.label} • ${thumb.attribution} (${thumb.license})`;

  return (
    <div className={frameClass} title={tooltip} data-temporal-status={temporal.status}>
      <span className={`taxon-temporal-dot temporal-${temporal.status}`}>
        {temporal.shortBadge}
      </span>
      <img
        ref={imgRef}
        src={thumb.imageUrl}
        data-fallback-src={fallback.imageUrl}
        data-taxon-thumb-id={node.id}
        data-taxon-needs-hydration={needsHydration ? 'true' : undefined}
        alt={`${node.scientificName} thumbnail (${temporal.status})`}
        width={sizePx}
        height={sizePx}
        decoding="async"
        loading={variant === 'hero' ? 'eager' : 'lazy'}
        fetchPriority={variant === 'hero' ? 'high' : undefined}
        className={getImgClassForThumb(thumb)}
        onError={() => {
          if (thumb.imageUrl !== fallback.imageUrl) {
            setThumb(fallback);
          }
        }}
      />
      <span className={badgeClass} data-taxon-badge-id={node.id}>
        {badgeText}
      </span>
    </div>
  );
}
