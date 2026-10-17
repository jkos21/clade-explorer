import { getOfflineFallbackThumbnail } from '../data/taxonSilhouettes.ts';
import { getTaxonTemporalStatus, type TemporalContext } from '../domain/geochronology.ts';
import { getAncestorIds } from '../domain/phylogeny.ts';
import {
  getImmediateTaxonThumbnail,
  hasResolvedTaxonThumbnail,
} from '../services/scientificApiClient.ts';
import type { CladeNode, TaxonMediaThumbnail } from '../types/lineage.ts';

export function getSourceBadgeText(thumb: TaxonMediaThumbnail): string {
  if (thumb.source === 'WikimediaCommons') return 'CC/Wiki';
  if (thumb.source === 'PhyloPic') return 'PhyloPic';
  return 'CC0';
}

export function getImgClassForThumb(thumb: TaxonMediaThumbnail): string {
  if (thumb.source === 'PhyloPic') return 'taxon-thumb-img is-phylopic';
  if (thumb.isSilhouette) return 'taxon-thumb-img is-silhouette';
  return 'taxon-thumb-img';
}

export function renderTaxonThumbHtml(
  node: CladeNode,
  ctx: TemporalContext,
  variant: 'tile' | 'hero' | 'split' = 'tile',
): string {
  const ancestorIds = getAncestorIds(node.id);
  const thumb = getImmediateTaxonThumbnail(node, ancestorIds);
  const fallback = getOfflineFallbackThumbnail(node, ancestorIds);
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
  const loadingAttr =
    variant === 'hero' ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
  const badgeText = getSourceBadgeText(thumb);
  const badgeClass =
    thumb.source === 'WikimediaCommons' ? 'taxon-thumb-badge is-photo' : 'taxon-thumb-badge';
  const tooltip = `${temporal.label} • ${thumb.attribution} (${thumb.license})`.replace(
    /"/g,
    '&quot;',
  );

  return `
    <div class="${frameClass}" title="${tooltip}" data-temporal-status="${temporal.status}">
      <span class="taxon-temporal-dot temporal-${temporal.status}">${temporal.shortBadge}</span>
      <img
        src="${thumb.imageUrl}"
        data-fallback-src="${fallback.imageUrl}"
        data-taxon-thumb-id="${node.id}"
        ${needsHydration ? 'data-taxon-needs-hydration="true"' : ''}
        alt="${node.scientificName} thumbnail (${temporal.status})"
        width="${sizePx}"
        height="${sizePx}"
        decoding="async"
        ${loadingAttr}
        class="${getImgClassForThumb(thumb)}"
      />
      <span class="${badgeClass}" data-taxon-badge-id="${node.id}">${badgeText}</span>
    </div>
  `;
}
