import './styles.css';
import {
  CANONICAL_CLADES,
  CANONICAL_SPLITS,
  SEED_PALEO_LOCALITIES,
} from './data/canonicalSplits.ts';
import { registerExtendedTaxa } from './data/extendedTaxa.ts';
import { getOfflineFallbackThumbnail } from './data/taxonSilhouettes.ts';
import {
  ALLOWED_SCIENTIFIC_HOSTS,
  VERNACULAR_SYNONYM_MAP,
  clearScientificCache,
  fetchAndGraftPbdbTaxon,
  fetchGplatesCoastlinesSvgPaths,
  fetchPbdbPaleoLocalities,
  fetchPhylopicSilhouette,
  fetchWikimediaBatchThumbnails,
  getImmediateTaxonThumbnail,
  getProvenanceLedger,
  hasResolvedTaxonThumbnail,
  resolveTaxonThumbnail,
  restorePersistedGraftedNodes,
} from './services/scientificApiClient.ts';
import type {
  CladeNode,
  GeologicalPeriodFilter,
  MainStageViewMode,
  PaleoLocality,
  TaxonMediaThumbnail,
  TaxonomicRank,
} from './types/lineage.ts';

// Register Denisovans, Hominin relatives, Megalodon, Woolly Mammoth, Trilobite & restore persisted discoveries
registerExtendedTaxa();
restorePersistedGraftedNodes();

interface ExplorerState {
  activeView: MainStageViewMode;
  selectedCladeId: string;
  compareCladeId: string;
  nameQuery: string;
  periodFilter: GeologicalPeriodFilter;
  scrubbedAgeMa: number;
  activeSplitId: string;
  liveLocalities: PaleoLocality[];
  gplatesSvgPaths: string[];
  gplatesAgeMa: number | null;
  focalSilhouette: { imageUrl: string; attribution: string } | null;
  showSecurityDrawer: boolean;
  statusMessage: string | null;
}

const state: ExplorerState = {
  activeView: 'zoom',
  selectedCladeId: 'species_tyrannosaurus_rex',
  compareCladeId: 'species_falco_peregrinus',
  nameQuery: '',
  periodFilter: 'Cretaceous',
  scrubbedAgeMa: 67.0,
  activeSplitId: 'split_amniota',
  liveLocalities: [...SEED_PALEO_LOCALITIES],
  gplatesSvgPaths: [],
  gplatesAgeMa: null,
  focalSilhouette: null,
  showSecurityDrawer: false,
  statusMessage: null,
};

const MAX_AGE_MA = 4200.0;
function ageMaToSlider(ageMa: number): number {
  const clamped = Math.max(0, Math.min(MAX_AGE_MA, ageMa));
  const ageNorm = Math.pow(clamped / MAX_AGE_MA, 0.35);
  return Math.round((1 - ageNorm) * 1000);
}
function sliderToAgeMa(sliderVal: number): number {
  const ageNorm = Math.max(0, Math.min(1, 1 - sliderVal / 1000));
  const raw = Math.pow(ageNorm, 1 / 0.35) * MAX_AGE_MA;
  return raw < 10 ? Number(raw.toFixed(2)) : Number(raw.toFixed(1));
}

const PERIOD_BOUNDS: Record<GeologicalPeriodFilter, [number, number]> = {
  all: [4200, 0],
  Precambrian: [4200, 541],
  Cambrian: [541, 485],
  'Ordovician-Silurian': [485, 419],
  Devonian: [419, 358.9],
  Carboniferous: [358.9, 298.9],
  Permian: [298.9, 251.9],
  Triassic: [251.9, 201.4],
  Jurassic: [201.4, 145.0],
  Cretaceous: [145.0, 66.0],
  'Paleogene-Neogene': [66.0, 2.58],
  'Quaternary-Modern': [2.58, 0.0],
};

function ageMaToGeologicalPeriod(ageMa: number): Exclude<GeologicalPeriodFilter, 'all'> {
  if (ageMa > 541) return 'Precambrian';
  if (ageMa > 485) return 'Cambrian';
  if (ageMa > 419) return 'Ordovician-Silurian';
  if (ageMa > 358.9) return 'Devonian';
  if (ageMa > 298.9) return 'Carboniferous';
  if (ageMa > 251.9) return 'Permian';
  if (ageMa > 201.4) return 'Triassic';
  if (ageMa > 145.0) return 'Jurassic';
  if (ageMa > 66.0) return 'Cretaceous';
  if (ageMa > 2.58) return 'Paleogene-Neogene';
  return 'Quaternary-Modern';
}

function getRepresentativeAgeMa(node: CladeNode): number {
  if (!node.extinct && node.stratigraphy.lateAgeMa === 0) {
    if (node.stratigraphy.period === 'Quaternary-Modern' || node.stratigraphy.earlyAgeMa <= 10) {
      return 0.0;
    }
    return node.stratigraphy.earlyAgeMa;
  }
  const mid = (node.stratigraphy.earlyAgeMa + node.stratigraphy.lateAgeMa) / 2;
  return mid < 1 ? Number(mid.toFixed(2)) : Number(mid.toFixed(1));
}

function getCladeGeologicalPeriod(node: CladeNode): Exclude<GeologicalPeriodFilter, 'all'> {
  const p = node.stratigraphy.period;
  if (
    p === 'Precambrian' ||
    p === 'Cambrian' ||
    p === 'Ordovician-Silurian' ||
    p === 'Devonian' ||
    p === 'Carboniferous' ||
    p === 'Permian' ||
    p === 'Triassic' ||
    p === 'Jurassic' ||
    p === 'Cretaceous' ||
    p === 'Paleogene-Neogene' ||
    p === 'Quaternary-Modern'
  ) {
    return p;
  }
  if (p.includes('Hadean') || p.includes('Archean') || p.includes('Proterozoic') || p.includes('Ediacaran')) {
    return 'Precambrian';
  }
  if (p.includes('Ordovician') || p.includes('Silurian')) {
    return 'Ordovician-Silurian';
  }
  if (p.includes('Paleogene') || p.includes('Neogene') || p.includes('Miocene') || p.includes('Pliocene')) {
    return 'Paleogene-Neogene';
  }
  if (p.includes('Quaternary') || p.includes('Pleistocene') || p.includes('Holocene')) {
    return 'Quaternary-Modern';
  }
  return ageMaToGeologicalPeriod(getRepresentativeAgeMa(node));
}

function getAncestorChain(cladeId: string): CladeNode[] {
  const chain: CladeNode[] = [];
  const visited = new Set<string>();
  let cursor: CladeNode | undefined = CANONICAL_CLADES[cladeId];
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    chain.unshift(cursor);
    cursor = cursor.parentId ? CANONICAL_CLADES[cursor.parentId] : undefined;
  }
  return chain;
}

/**
 * Computes the Most Recent Common Ancestor (MRCA) between any two lineages in O(depth).
 */
function computeMrca(cladeAId: string, cladeBId: string): CladeNode | null {
  const chainA = getAncestorChain(cladeAId);
  const chainB = getAncestorChain(cladeBId);
  const setB = new Set(chainB.map((n) => n.id));
  let mrca: CladeNode | null = null;
  for (const node of chainA) {
    if (setB.has(node.id)) {
      mrca = node;
    }
  }
  return mrca;
}

function getAllDescendants(cladeId: string, maxDepth = 12): { node: CladeNode; depth: number }[] {
  const results: { node: CladeNode; depth: number }[] = [];
  const visited = new Set<string>([cladeId]);

  function walk(currentId: string, depth: number): void {
    if (depth > maxDepth) return;
    const current = CANONICAL_CLADES[currentId];
    if (!current) return;
    for (const childId of current.childIds) {
      if (visited.has(childId)) continue;
      visited.add(childId);
      const childNode = CANONICAL_CLADES[childId];
      if (childNode) {
        results.push({ node: childNode, depth });
        walk(childId, depth + 1);
      }
    }
  }

  walk(cladeId, 1);
  return results;
}

function getNearNeighbors(focal: CladeNode): {
  immediateSisters: CladeNode[];
  nearCousins: { node: CladeNode; relationLabel: string }[];
} {
  const immediateSisters = focal.sisterCladeIds
    .map((id) => CANONICAL_CLADES[id])
    .filter((n): n is CladeNode => Boolean(n));

  const nearCousins: { node: CladeNode; relationLabel: string }[] = [];
  const seen = new Set<string>([focal.id, ...focal.sisterCladeIds]);

  const parent = focal.parentId ? CANONICAL_CLADES[focal.parentId] : undefined;
  if (parent) {
    for (const auntId of parent.sisterCladeIds) {
      const aunt = CANONICAL_CLADES[auntId];
      if (!aunt) continue;
      if (!seen.has(aunt.id)) {
        seen.add(aunt.id);
        nearCousins.push({
          node: aunt,
          relationLabel: `Sister ${aunt.rank} to ${parent.scientificName}`,
        });
      }
      for (const cousinId of aunt.childIds) {
        const cousin = CANONICAL_CLADES[cousinId];
        if (cousin && !seen.has(cousin.id)) {
          seen.add(cousin.id);
          nearCousins.push({
            node: cousin,
            relationLabel: `Cousin ${cousin.rank} (via ${aunt.scientificName})`,
          });
        }
      }
    }

    const grandParent = parent.parentId ? CANONICAL_CLADES[parent.parentId] : undefined;
    if (grandParent) {
      for (const grandAuntId of grandParent.sisterCladeIds) {
        const grandAunt = CANONICAL_CLADES[grandAuntId];
        if (!grandAunt) continue;
        if (!seen.has(grandAunt.id)) {
          seen.add(grandAunt.id);
          nearCousins.push({
            node: grandAunt,
            relationLabel: `Sister ${grandAunt.rank} to ${grandParent.scientificName}`,
          });
        }
        for (const secondCousinId of grandAunt.childIds) {
          const secondCousin = CANONICAL_CLADES[secondCousinId];
          if (secondCousin && !seen.has(secondCousin.id)) {
            seen.add(secondCousin.id);
            nearCousins.push({
              node: secondCousin,
              relationLabel: `Cousin ${secondCousin.rank} (in ${grandAunt.scientificName})`,
            });
          }
        }
      }
    }
  }

  return { immediateSisters, nearCousins };
}

function matchesSearchQuery(node: CladeNode, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const mappedSynonym = VERNACULAR_SYNONYM_MAP[q]?.toLowerCase();
  return (
    node.scientificName.toLowerCase().includes(q) ||
    node.commonName.toLowerCase().includes(q) ||
    node.rank.toLowerCase().includes(q) ||
    node.stratigraphy.period.toLowerCase().includes(q) ||
    Boolean(mappedSynonym && node.scientificName.toLowerCase().includes(mappedSynonym))
  );
}

function matchesTimeAndLevelFilters(node: CladeNode): boolean {
  if (state.periodFilter !== 'all') {
    const [maxAge, minAge] = PERIOD_BOUNDS[state.periodFilter];
    const overlaps =
      node.stratigraphy.earlyAgeMa >= minAge && node.stratigraphy.lateAgeMa <= maxAge;
    if (!overlaps) return false;
  }

  if (state.nameQuery.trim() && !matchesSearchQuery(node, state.nameQuery)) {
    return false;
  }

  return true;
}

function getAncestorIdsForNode(cladeId: string): string[] {
  return getAncestorChain(cladeId).map((n) => n.id);
}

function getSourceBadgeText(thumb: TaxonMediaThumbnail): string {
  if (thumb.source === 'WikimediaCommons') return 'CC/Wiki';
  if (thumb.source === 'PhyloPic') return 'PhyloPic';
  return 'CC0';
}

function getImgClassForThumb(thumb: TaxonMediaThumbnail): string {
  if (thumb.source === 'PhyloPic') return 'taxon-thumb-img is-phylopic';
  if (thumb.isSilhouette) return 'taxon-thumb-img is-silhouette';
  return 'taxon-thumb-img';
}

export type TemporalPresentationState = 'extant' | 'unoriginated' | 'extinct';

/**
 * Evaluates whether a taxon is extant (alive), not yet originated (grayed out),
 * or already extinct (red-tinted) relative to the active period filter or scrubbed timeline horizon.
 */
function getTaxonTemporalStatus(node: CladeNode): {
  status: TemporalPresentationState;
  shortBadge: string;
  label: string;
} {
  const fad = node.stratigraphy.earlyAgeMa;
  const lad = node.stratigraphy.lateAgeMa;

  if (state.periodFilter !== 'all') {
    const [periodStartMa, periodEndMa] = PERIOD_BOUNDS[state.periodFilter];
    if (periodEndMa > fad) {
      return {
        status: 'unoriginated',
        shortBadge: '⏳ PRE',
        label: `Did not exist yet in ${state.periodFilter} (originated later at ${fad} Ma)`,
      };
    }
    if (periodStartMa < lad || (lad === 0 && node.extinct && periodStartMa < 0)) {
      return {
        status: 'extinct',
        shortBadge: '† EXT',
        label: `Already extinct by ${state.periodFilter} (last appearance at ${lad} Ma)`,
      };
    }
    return {
      status: 'extant',
      shortBadge: '● LIVE',
      label: `Extant / Active during ${state.periodFilter} (${fad}–${lad} Ma)`,
    };
  }

  const horizonMa = state.scrubbedAgeMa;
  if (horizonMa > fad) {
    return {
      status: 'unoriginated',
      shortBadge: '⏳ PRE',
      label: `Did not exist yet at ${horizonMa} Ma (originated at ${fad} Ma)`,
    };
  }
  if (horizonMa < lad || (horizonMa === 0 && node.extinct && lad === 0)) {
    return {
      status: 'extinct',
      shortBadge: '† EXT',
      label: `Already extinct by ${horizonMa} Ma (extinct at ${lad} Ma)`,
    };
  }
  return {
    status: 'extant',
    shortBadge: '● LIVE',
    label: `Extant / Active at ${horizonMa} Ma (${fad}–${lad} Ma)`,
  };
}

function renderTaxonThumbHtml(
  node: CladeNode,
  variant: 'tile' | 'hero' | 'split' = 'tile',
): string {
  const ancestorIds = getAncestorIdsForNode(node.id);
  const thumb = getImmediateTaxonThumbnail(node, ancestorIds);
  const fallback = getOfflineFallbackThumbnail(node, ancestorIds);
  const temporal = getTaxonTemporalStatus(node);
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

const pendingHydrationIds = new Set<string>();
let hydrationTimerId: ReturnType<typeof setTimeout> | null = null;
let thumbnailObserver: IntersectionObserver | null = null;
let prewarmScheduled = false;

function patchTaxonThumbnailInDom(cladeId: string, media: TaxonMediaThumbnail): void {
  const imgs = document.querySelectorAll<HTMLImageElement>(
    `img[data-taxon-thumb-id="${cladeId}"]`,
  );
  const badges = document.querySelectorAll<HTMLElement>(
    `span[data-taxon-badge-id="${cladeId}"]`,
  );

  badges.forEach((badge) => {
    badge.textContent = getSourceBadgeText(media);
    badge.classList.toggle('is-photo', media.source === 'WikimediaCommons');
  });

  imgs.forEach((img) => {
    img.removeAttribute('data-taxon-needs-hydration');
    const frame = img.closest<HTMLElement>('.taxon-thumb-frame');
    if (frame) {
      const node = CANONICAL_CLADES[cladeId];
      const tempLabel = node ? `${getTaxonTemporalStatus(node).label} • ` : '';
      frame.title = `${tempLabel}${media.attribution} (${media.license})`;
    }
    if (img.src === media.imageUrl) return;

    const preload = new Image();
    preload.decoding = 'async';
    preload.onload = () => {
      img.src = media.imageUrl;
      img.className = getImgClassForThumb(media);
    };
    preload.src = media.imageUrl;
  });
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
      patchTaxonThumbnailInDom(id, thumb);
    }

    const missedNodes = nodes.filter((n) => !batchResolved.has(n.id)).slice(0, 3);
    for (const missed of missedNodes) {
      const resolved = await resolveTaxonThumbnail(missed, getAncestorIdsForNode(missed.id));
      patchTaxonThumbnailInDom(missed.id, resolved);
    }
  } catch {
    // Offline fallback SVG silhouettes remain in place seamlessly
  }
}

function queueTaxonForHydration(cladeId: string): void {
  if (hasResolvedTaxonThumbnail(cladeId)) return;
  pendingHydrationIds.add(cladeId);
  if (!hydrationTimerId) {
    hydrationTimerId = setTimeout(() => {
      void flushPendingThumbnailHydration();
    }, 45);
  }
}

function observeVisibleTaxonThumbnails(): void {
  document.querySelectorAll<HTMLImageElement>('img[data-fallback-src]').forEach((img) => {
    img.addEventListener(
      'error',
      () => {
        const fb = img.dataset.fallbackSrc;
        if (fb && img.src !== fb) {
          img.src = fb;
          img.className = 'taxon-thumb-img is-silhouette';
        }
      },
      { once: true },
    );
  });

  if (thumbnailObserver) {
    thumbnailObserver.disconnect();
  }

  const unhydratedImgs = document.querySelectorAll<HTMLImageElement>(
    'img[data-taxon-needs-hydration="true"]',
  );
  if (unhydratedImgs.length === 0) return;

  if (typeof IntersectionObserver !== 'undefined') {
    thumbnailObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLImageElement;
            const cladeId = target.dataset.taxonThumbId;
            thumbnailObserver?.unobserve(target);
            if (cladeId) {
              queueTaxonForHydration(cladeId);
            }
          }
        }
      },
      { rootMargin: '180px 0px' },
    );

    unhydratedImgs.forEach((img) => thumbnailObserver?.observe(img));
  } else {
    unhydratedImgs.forEach((img) => {
      const cladeId = img.dataset.taxonThumbId;
      if (cladeId) queueTaxonForHydration(cladeId);
    });
  }

  if (!prewarmScheduled) {
    prewarmScheduled = true;
    setTimeout(() => {
      const remaining = Object.values(CANONICAL_CLADES).filter(
        (n) => !hasResolvedTaxonThumbnail(n.id),
      );
      if (remaining.length > 0) {
        void fetchWikimediaBatchThumbnails(remaining, 160).then((batchMap) => {
          for (const [id, thumb] of batchMap.entries()) {
            patchTaxonThumbnailInDom(id, thumb);
          }
        });
      }
    }, 900);
  }
}

function selectClade(cladeId: string, options?: { syncPeriod?: boolean }): void {
  const node = CANONICAL_CLADES[cladeId];
  if (!node) return;
  state.selectedCladeId = cladeId;
  state.scrubbedAgeMa = getRepresentativeAgeMa(node);
  if (options?.syncPeriod || state.periodFilter !== 'all') {
    state.periodFilter = getCladeGeologicalPeriod(node);
  }
  state.focalSilhouette = null;
  renderApp();

  void resolveTaxonThumbnail(node, getAncestorIdsForNode(node.id)).then((thumb) => {
    patchTaxonThumbnailInDom(node.id, thumb);
  });

  void fetchPhylopicSilhouette(node.scientificName).then((sil) => {
    if (state.selectedCladeId === cladeId && sil) {
      state.focalSilhouette = sil;
    }
  });
}

function renderLineageZoomStage(focal: CladeNode): string {
  const ancestors = getAncestorChain(focal.id);
  const directAncestors = ancestors.slice(0, -1);
  const immediateParent = directAncestors[directAncestors.length - 1] ?? null;
  const { immediateSisters, nearCousins } = getNearNeighbors(focal);
  const descendants = getAllDescendants(focal.id);
  const firstChild = focal.childIds[0] ? CANONICAL_CLADES[focal.childIds[0]] : null;

  const compareTarget =
    CANONICAL_CLADES[state.compareCladeId] ?? CANONICAL_CLADES['species_homo_sapiens'];
  const mrcaNode = computeMrca(focal.id, compareTarget.id);

  const svgParentName = immediateParent ? immediateParent.scientificName : 'Origin of Life';
  const svgSisters = immediateSisters.slice(0, 3);
  const svgChildren = focal.childIds
    .map((id) => CANONICAL_CLADES[id])
    .filter((c): c is CladeNode => Boolean(c))
    .slice(0, 4);

  return `
    <div class="zoom-control-strip">
      <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
        <button
          class="action-pill"
          ${immediateParent ? `data-select-clade="${immediateParent.id}"` : 'disabled style="opacity:0.4;cursor:not-allowed;"'}
        >
          🔍&minus; Zoom Out 1 Level ${immediateParent ? `(to ${immediateParent.rank.toUpperCase()}: ${immediateParent.scientificName})` : '(At Root LUCA)'}
        </button>
        <span class="badge" style="font-size:0.78rem;padding:0.25rem 0.6rem;">
          Current Level: ${focal.rank.toUpperCase()} &bull; ${focal.scientificName}
        </span>
        <button
          class="action-pill"
          ${firstChild ? `data-select-clade="${firstChild.id}"` : 'disabled style="opacity:0.4;cursor:not-allowed;"'}
        >
          🔍+ Zoom In 1 Level ${firstChild ? `(to ${firstChild.rank.toUpperCase()}: ${firstChild.scientificName})` : '(At Terminal Species Tip)'}
        </button>
      </div>
      <div style="display:flex;align-items:center;gap:0.35rem;flex-wrap:wrap;">
        <span style="font-size:0.75rem;color:var(--text-muted);">Jump Up Ancestor Chain:</span>
        ${ancestors
          .map(
            (a) => `
              <button class="crumb-chip ${a.id === focal.id ? 'active' : ''}" data-select-clade="${a.id}" title="${a.rank}: ${a.commonName}">
                ${a.scientificName.split(' ')[0]} <span style="opacity:0.65;font-size:0.68rem;">(${a.rank})</span>
              </button>
            `,
          )
          .join('<span style="color:var(--text-muted);">&rarr;</span>')}
      </div>
    </div>

    <!-- MRCA DIVERGENCE COMPARATOR BAR -->
    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.6rem;flex-wrap:wrap;background:var(--bg-primary);border:1px solid var(--border-subtle);border-radius:9px;padding:0.48rem 0.85rem;font-size:0.79rem;">
      <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
        <strong style="color:var(--accent-emerald);">🧬 MRCA Common Ancestor Finder:</strong>
        <span>Compare <strong><em>${focal.scientificName}</em></strong> against:</span>
        <select id="select-mrca-compare" class="select-pill" style="width:auto;">
          ${Object.values(CANONICAL_CLADES)
            .map(
              (c) => `
                <option value="${c.id}" ${c.id === compareTarget.id ? 'selected' : ''}>
                  ${c.scientificName} (${c.commonName.slice(0, 36)})
                </option>
              `,
            )
            .join('')}
        </select>
      </div>
      <div>
        ${
          mrcaNode
            ? `Shared Common Ancestor: <button class="crumb-chip active" data-select-clade="${mrcaNode.id}"><strong>${mrcaNode.scientificName}</strong> (${mrcaNode.rank}, ~${mrcaNode.stratigraphy.earlyAgeMa} Ma)</button>`
            : 'Traces to LUCA (~4,200 Ma)'
        }
      </div>
    </div>

    <div class="lineage-three-zones">
      <!-- ZONE 1: DIRECT ANCESTOR LINEAGE -->
      <section class="zone-panel">
        <div class="zone-title" style="color:var(--accent-violet);">
          <span>⬆️ 1. Direct Ancestors (${directAncestors.length} Steps from LUCA)</span>
          <span class="badge" style="color:var(--accent-violet);">4,200 Ma &rarr; ${focal.stratigraphy.earlyAgeMa} Ma</span>
        </div>
        ${
          directAncestors.length === 0
            ? `<div style="font-size:0.8rem;color:var(--text-muted);padding:0.5rem;">
                <strong>LUCA</strong> is the root of all cellular life (~4,200 Ma). Select any descendant on the right to trace its ancestor path!
               </div>`
            : directAncestors
                .map(
                  (anc, idx) => `
                    <div class="clade-card" data-select-clade="${anc.id}" style="border-left:3px solid ${anc.stratigraphy.icsColorHex};">
                      <div class="clade-card-row">
                        ${renderTaxonThumbHtml(anc, 'tile')}
                        <div class="clade-card-body">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
                            <span style="font-size:0.82rem;"><strong>${idx + 1}. ${anc.scientificName}</strong></span>
                            <span class="badge">${anc.rank}</span>
                          </div>
                          <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.15rem;">
                            ${anc.commonName} &bull; ${anc.stratigraphy.earlyAgeMa}–${anc.stratigraphy.lateAgeMa} Ma
                          </div>
                          <div style="font-size:0.72rem;color:var(--accent-cyan);margin-top:0.22rem;">
                            🧬 ${anc.diagnosticTraits[0] ?? ''}
                          </div>
                        </div>
                      </div>
                    </div>
                  `,
                )
                .join('')
        }
      </section>

      <!-- ZONE 2: FOCAL TAXON & NEAR NEIGHBORS -->
      <section class="zone-panel">
        <div class="zone-title" style="color:var(--accent-cyan);">
          <span>🎯 2. Selected Taxon &amp; Near Neighbors (Sister Lineages &amp; Cousins)</span>
          <span class="badge">${focal.stratigraphy.period}</span>
        </div>

        <div class="focal-hero-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;">
            ${renderTaxonThumbHtml(focal, 'hero')}
            <div style="flex:1;min-width:170px;">
              <span class="badge" style="background:var(--accent-cyan);color:#090d16;">SELECTED ${focal.rank.toUpperCase()}</span>
              <h2 style="font-size:1.25rem;margin-top:0.25rem;"><em>${focal.scientificName}</em></h2>
              <div style="font-size:0.86rem;color:var(--text-muted);">${focal.commonName}</div>
            </div>
            <div style="text-align:right;">
              <span class="badge" style="background:${focal.stratigraphy.icsColorHex}33;color:${focal.stratigraphy.icsColorHex};font-size:0.78rem;">
                ${focal.stratigraphy.earlyAgeMa}–${focal.stratigraphy.lateAgeMa} Ma (${focal.stratigraphy.period})
              </span>
              <div style="font-size:0.74rem;margin-top:0.25rem;color:${focal.extinct ? 'var(--accent-rose)' : 'var(--accent-emerald)'};">
                ${focal.extinct ? '† Extinct Lineage' : '● Living / Extant Lineage'} &bull; Diet: ${focal.diet}
              </div>
            </div>
          </div>

          <div style="font-size:0.8rem;line-height:1.45;background:rgba(0,0,0,0.28);padding:0.55rem 0.7rem;border-radius:7px;">
            <strong>Diagnostic Evolutionary Traits:</strong>
            <ul style="padding-left:1.1rem;margin-top:0.2rem;">
              ${focal.diagnosticTraits.map((t) => `<li>${t}</li>`).join('')}
            </ul>
          </div>

          <div style="font-size:0.78rem;color:var(--text-muted);">
            <strong>🌍 Earth Geography (${focal.stratigraphy.stage}):</strong> ${focal.paleogeographySummary}
          </div>
        </div>

        <div style="background:#08111f;border:1px solid var(--border-subtle);border-radius:8px;padding:0.55rem;">
          <div style="font-size:0.7rem;color:var(--text-muted);margin-bottom:0.3rem;text-transform:uppercase;letter-spacing:0.05em;">
            Local Cladogram Slice (Parent &rarr; Focal + Sister Lineages &rarr; Immediate Children)
          </div>
          <svg viewBox="0 0 540 145" style="width:100%;height:auto;">
            <rect x="8" y="55" width="125" height="34" rx="6" fill="#192338" stroke="#a78bfa" stroke-width="1.5" />
            <text x="16" y="70" fill="#a78bfa" font-size="9" font-weight="700">PARENT</text>
            <text x="16" y="82" fill="#f1f5f9" font-size="10">${svgParentName.slice(0, 18)}</text>

            <line x1="133" y1="72" x2="175" y2="72" stroke="#38bdf8" stroke-width="2" />
            <line x1="175" y1="26" x2="175" y2="118" stroke="#38bdf8" stroke-width="1.5" />
            <line x1="175" y1="42" x2="205" y2="42" stroke="#38bdf8" stroke-width="2" />

            <rect x="205" y="22" width="145" height="40" rx="6" fill="#17253b" stroke="#38bdf8" stroke-width="2" />
            <text x="213" y="37" fill="#38bdf8" font-size="9" font-weight="700">FOCAL (${focal.rank.toUpperCase()})</text>
            <text x="213" y="51" fill="#ffffff" font-size="10" font-weight="700">${focal.scientificName.slice(0, 20)}</text>

            ${
              svgSisters.length === 0
                ? `<text x="205" y="102" fill="#94a3b8" font-size="10">Monotypic / No direct sister at this node</text>`
                : svgSisters
                    .map(
                      (sis, i) => `
                        <line x1="175" y1="${88 + i * 28}" x2="205" y2="${88 + i * 28}" stroke="#34d399" stroke-width="1.5" />
                        <rect x="205" y="${74 + i * 28}" width="145" height="24" rx="5" fill="#192338" stroke="#34d399" stroke-width="1" />
                        <text x="213" y="${90 + i * 28}" fill="#34d399" font-size="9.5">Sister: ${sis.scientificName.slice(0, 17)}</text>
                      `,
                    )
                    .join('')
            }

            ${
              svgChildren.length > 0
                ? svgChildren
                    .map(
                      (ch, i) => `
                        <line x1="350" y1="42" x2="395" y2="${24 + i * 30}" stroke="#fbbf24" stroke-width="1.5" />
                        <rect x="395" y="${12 + i * 30}" width="135" height="24" rx="5" fill="#192338" stroke="#fbbf24" stroke-width="1" />
                        <text x="402" y="${28 + i * 30}" fill="#fbbf24" font-size="9.5">&rarr; ${ch.scientificName.slice(0, 18)}</text>
                      `,
                    )
                    .join('')
                : `<text x="372" y="45" fill="#94a3b8" font-size="9.5">(Terminal Species Tip)</text>`
            }
          </svg>
        </div>

        <div>
          <div style="font-size:0.76rem;font-weight:700;color:var(--accent-emerald);margin-bottom:0.35rem;">
            ↔️ Immediate Sister Lineages (Same Parent: ${immediateParent ? immediateParent.scientificName : 'Root'})
          </div>
          <div style="display:flex;flex-direction:column;gap:0.4rem;">
            ${
              immediateSisters.length === 0
                ? `<div style="font-size:0.78rem;color:var(--text-muted);">No sibling branches recorded directly under the same parent node; see Near Cousins below.</div>`
                : immediateSisters
                    .map(
                      (sis) => `
                        <div class="clade-card" data-select-clade="${sis.id}" style="border-left:3px solid var(--accent-emerald);">
                          <div class="clade-card-row">
                            ${renderTaxonThumbHtml(sis, 'tile')}
                            <div class="clade-card-body">
                              <div style="display:flex;justify-content:space-between;align-items:center;">
                                <strong><em>${sis.scientificName}</em></strong>
                                <span class="badge" style="color:var(--accent-emerald);">Sister ${sis.rank} (${sis.stratigraphy.earlyAgeMa}–${sis.stratigraphy.lateAgeMa} Ma)</span>
                              </div>
                              <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.15rem;">${sis.commonName}</div>
                            </div>
                          </div>
                        </div>
                      `,
                    )
                    .join('')
            }
          </div>
        </div>

        <div>
          <div style="font-size:0.76rem;font-weight:700;color:var(--accent-amber);margin-bottom:0.35rem;">
            🌿 Near Neighbor Cousins (Adjacent Genera, Subfamilies &amp; Sister Clades)
          </div>
          <div style="display:flex;flex-direction:column;gap:0.4rem;">
            ${
              nearCousins.length === 0
                ? `<div style="font-size:0.78rem;color:var(--text-muted);">Select any genus, species, or family to inspect its cousin branches.</div>`
                : nearCousins
                    .slice(0, 8)
                    .map(
                      (c) => `
                        <div class="clade-card" data-select-clade="${c.node.id}" style="border-left:3px solid var(--accent-amber);">
                          <div class="clade-card-row">
                            ${renderTaxonThumbHtml(c.node, 'tile')}
                            <div class="clade-card-body">
                              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
                                <strong><em>${c.node.scientificName}</em></strong>
                                <span class="badge" style="color:var(--accent-amber);">${c.relationLabel}</span>
                              </div>
                              <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.15rem;">
                                ${c.node.commonName} (${c.node.stratigraphy.earlyAgeMa}–${c.node.stratigraphy.lateAgeMa} Ma)
                              </div>
                            </div>
                          </div>
                        </div>
                      `,
                    )
                    .join('')
            }
          </div>
        </div>
      </section>

      <!-- ZONE 3: DESCENDANTS & DOWNSTREAM RADIATION -->
      <section class="zone-panel">
        <div class="zone-title" style="color:var(--accent-amber);">
          <span>⬇️ 3. Descendants &amp; Radiating Subtree (${descendants.length})</span>
          <span class="badge" style="color:var(--accent-amber);">Downstream Lineages</span>
        </div>
        ${
          descendants.length === 0
            ? `<div style="font-size:0.8rem;color:var(--text-muted);line-height:1.5;padding:0.4rem;">
                <p><strong><em>${focal.scientificName}</em></strong> is a terminal <strong>${focal.rank}</strong> tip in this view${
                  focal.extinct
                    ? ` that went extinct at <strong>${focal.stratigraphy.lateAgeMa} Ma</strong>.`
                    : ` that is <strong>alive today (0 Ma)</strong>.`
                }</p>
                ${
                  immediateParent
                    ? `<button class="action-pill" style="margin-top:0.6rem;width:100%;" data-select-clade="${immediateParent.id}">
                        🔍&minus; Zoom Out to ${immediateParent.scientificName} (${immediateParent.rank}) to See Sibling &amp; Cousin Descendants
                       </button>`
                    : ''
                }
               </div>`
            : descendants
                .map(
                  ({ node: desc, depth }) => `
                    <div
                      class="clade-card"
                      data-select-clade="${desc.id}"
                      style="margin-left:${Math.min(depth - 1, 4) * 0.65}rem;border-left:3px solid ${desc.stratigraphy.icsColorHex};"
                    >
                      <div class="clade-card-row">
                        ${renderTaxonThumbHtml(desc, 'tile')}
                        <div class="clade-card-body">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.35rem;">
                            <span style="font-size:0.82rem;">
                              <span style="color:var(--accent-amber);">&rdsh;</span>
                              <strong><em>${desc.scientificName}</em></strong>
                            </span>
                            <span class="badge">${desc.rank}</span>
                          </div>
                          <div style="font-size:0.74rem;color:var(--text-muted);margin-top:0.15rem;">
                            ${desc.commonName} &bull; ${desc.stratigraphy.earlyAgeMa}–${desc.stratigraphy.lateAgeMa} Ma
                            ${desc.extinct ? '' : ' <strong style="color:var(--accent-emerald);">&bull; Living Descendant</strong>'}
                          </div>
                        </div>
                      </div>
                    </div>
                  `,
                )
                .join('')
        }
      </section>
    </div>
  `;
}

function renderLevelMatrix(focal: CladeNode): string {
  const columns: { title: string; ranks: TaxonomicRank[] }[] = [
    { title: '1. Root, Domain & Kingdom', ranks: ['root', 'domain', 'kingdom'] },
    { title: '2. Phylum, Subphylum & Class', ranks: ['phylum', 'subphylum', 'superclass', 'class'] },
    { title: '3. Major Clades & Orders', ranks: ['clade', 'superorder', 'order', 'suborder', 'infraorder'] },
    { title: '4. Superfamily, Family & Subfamily', ranks: ['superfamily', 'family', 'subfamily', 'tribe'] },
    { title: '5. Genus & Species Level', ranks: ['genus', 'species'] },
  ];

  const matchingNodes = Object.values(CANONICAL_CLADES).filter(matchesTimeAndLevelFilters);
  const ancestorIds = new Set(getAncestorChain(focal.id).map((a) => a.id));

  return `
    <div>
      <h2 style="font-size:1.05rem;">
        🪟 Taxonomic Level Matrix &mdash; Showing ${matchingNodes.length} Lineages Matching Active Time, Level &amp; Name Filters
      </h2>
      <p style="font-size:0.8rem;color:var(--text-muted);margin-top:0.2rem;">
        Nodes in <strong style="color:var(--accent-cyan);">cyan</strong> belong to the direct ancestor/descendant chain of <strong><em>${focal.scientificName}</em></strong>. Click any card to focus and inspect its ancestors and descendants.
      </p>
    </div>
    <div class="rank-columns">
      ${columns
        .map((col) => {
          const items = matchingNodes.filter((n) => col.ranks.includes(n.rank));
          return `
            <div class="rank-column">
              <div class="zone-title" style="color:var(--accent-cyan);">
                <span>${col.title}</span>
                <span class="badge">${items.length}</span>
              </div>
              ${
                items.length === 0
                  ? '<div style="font-size:0.75rem;color:var(--text-muted);">No taxa in this level for current filter</div>'
                  : items
                      .map((n) => {
                        const isSelected = n.id === focal.id;
                        const isInChain = ancestorIds.has(n.id);
                        return `
                          <div
                            class="clade-card ${isSelected ? 'selected' : ''}"
                            data-select-clade="${n.id}"
                            style="${isInChain && !isSelected ? 'border-color:rgba(56,189,248,0.55);' : ''}"
                          >
                            <div class="clade-card-row">
                              ${renderTaxonThumbHtml(n, 'tile')}
                              <div class="clade-card-body">
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.3rem;">
                                  <strong><em>${n.scientificName}</em></strong>
                                  <span class="badge">${n.rank}</span>
                                </div>
                                <div style="font-size:0.74rem;color:var(--text-muted);margin-top:0.15rem;">${n.commonName}</div>
                                <div class="badge-row">
                                  <span class="badge" style="background:${n.stratigraphy.icsColorHex}33;color:${n.stratigraphy.icsColorHex};">
                                    ${n.stratigraphy.earlyAgeMa}–${n.stratigraphy.lateAgeMa} Ma (${n.stratigraphy.period})
                                  </span>
                                  ${n.extinct ? '<span class="badge" style="color:var(--accent-rose);">† Extinct</span>' : '<span class="badge" style="color:var(--accent-emerald);">● Extant</span>'}
                                </div>
                              </div>
                            </div>
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function render2dPaleoMap(focal: CladeNode): string {
  const age = state.scrubbedAgeMa;
  let configurationName = 'Modern Cenozoic Continents (0–66 Ma)';
  let mapPolygonsSvg = '';

  if (age > 541) {
    configurationName = 'Precambrian Cratons, Rodinia / Pannotia & Global Primordial Ocean (4,200–541 Ma)';
    mapPolygonsSvg = `
      <polygon points="240,120 470,115 495,255 255,265" fill="#2b1e3a" stroke="#a78bfa" stroke-width="1.5" />
      <text x="305" y="190" fill="#a78bfa" font-size="12" font-weight="700">Supercontinent Rodinia / Pannotia &amp; Primordial Cratons</text>
    `;
  } else if (age > 320) {
    configurationName = 'Early–Mid Paleozoic: Gondwana in the South & Laurentia / Baltica / Euramerica at the Equator (541–320 Ma)';
    mapPolygonsSvg = `
      <polygon points="170,135 310,130 320,195 180,200" fill="#1e3a2f" stroke="#34d399" stroke-width="1.5" />
      <text x="195" y="168" fill="#34d399" font-size="11" font-weight="700">Laurentia / Euramerica (Equatorial Reefs)</text>
      <polygon points="260,220 560,215 540,340 280,345" fill="#1e2f3a" stroke="#38bdf8" stroke-width="1.5" />
      <text x="370" y="285" fill="#38bdf8" font-size="12" font-weight="700">Supercontinent Gondwana</text>
    `;
  } else if (age > 180) {
    configurationName = 'Late Carboniferous, Permian & Triassic Supercontinent Pangaea surrounded by Panthalassa (320–180 Ma)';
    mapPolygonsSvg = `
      <polygon points="235,45 435,55 415,175 475,295 275,325 220,185" fill="#2d261e" stroke="#fbbf24" stroke-width="1.5" />
      <text x="275" y="165" fill="#fbbf24" font-size="13" font-weight="700">SUPERCONTINENT PANGAEA</text>
      <text x="415" y="195" fill="#38bdf8" font-size="11" font-weight="600">Tethys Ocean</text>
    `;
  } else if (age > 105) {
    configurationName = 'Jurassic & Early Cretaceous: Laurasia (North) Rifting from Gondwana (South) (180–105 Ma)';
    mapPolygonsSvg = `
      <polygon points="150,55 560,55 545,148 165,152" fill="#1e3a2f" stroke="#34d399" stroke-width="1.5" />
      <text x="310" y="105" fill="#34d399" font-size="12" font-weight="700">LAURASIA (North America + Eurasia)</text>
      <polygon points="225,195 520,195 495,320 245,320" fill="#1e2f3a" stroke="#38bdf8" stroke-width="1.5" />
      <text x="325" y="260" fill="#38bdf8" font-size="12" font-weight="700">GONDWANA (South America, Africa, India, Antarctica, Australia)</text>
    `;
  } else if (age >= 60) {
    configurationName = 'Late Cretaceous High Sea-Level World: Island Continent Laramidia, Western Interior Seaway & Appalachia (105–66 Ma)';
    mapPolygonsSvg = `
      <polygon points="130,52 185,48 198,142 162,148 135,108" fill="#1e3a2f" stroke="#34d399" stroke-width="1.5" />
      <text x="138" y="88" fill="#34d399" font-size="10.5" font-weight="700">Laramidia</text>
      <polygon points="212,60 258,58 252,135 215,138" fill="#1e3a2f" stroke="#34d399" stroke-width="1.2" />
      <text x="216" y="100" fill="#94a3b8" font-size="9.5">Appalachia</text>
      <text x="182" y="122" fill="#38bdf8" font-size="8.5" font-weight="600">W. Interior Seaway</text>
      <polygon points="380,48 615,52 630,145 405,140" fill="#1e3a2f" stroke="#34d399" stroke-width="1.5" />
      <text x="465" y="96" fill="#34d399" font-size="11" font-weight="700">Eurasia / Eastern Asiamerica</text>
      <polygon points="220,195 310,195 300,310 235,315" fill="#1e2f3a" stroke="#38bdf8" stroke-width="1.2" />
      <text x="235" y="252" fill="#94a3b8" font-size="10">South America</text>
      <polygon points="355,165 465,170 455,285 365,280" fill="#1e2f3a" stroke="#38bdf8" stroke-width="1.2" />
      <text x="392" y="225" fill="#94a3b8" font-size="10">Africa</text>
    `;
  } else {
    mapPolygonsSvg = `
      <polygon points="115,48 255,52 230,155 145,150" fill="#1e3a2f" stroke="#34d399" stroke-width="1.5" />
      <text x="150" y="102" fill="#34d399" font-size="10.5" font-weight="700">North America</text>
      <polygon points="225,185 308,195 288,318 240,315" fill="#1e3a2f" stroke="#34d399" stroke-width="1.5" />
      <text x="238" y="248" fill="#34d399" font-size="10">South America</text>
      <polygon points="345,45 635,50 615,165 355,150" fill="#1e3a2f" stroke="#34d399" stroke-width="1.5" />
      <text x="465" y="102" fill="#34d399" font-size="11" font-weight="700">Eurasia</text>
      <polygon points="348,155 460,162 442,285 365,280" fill="#1e3a2f" stroke="#34d399" stroke-width="1.5" />
      <text x="382" y="218" fill="#34d399" font-size="10.5" font-weight="700">Africa</text>
      <polygon points="545,235 635,235 630,295 550,295" fill="#1e2f3a" stroke="#38bdf8" stroke-width="1.2" />
      <text x="565" y="268" fill="#38bdf8" font-size="10">Australia</text>
    `;
  }

  const gplatesOverlaySvg =
    state.gplatesSvgPaths.length > 0
      ? `<g opacity="0.85">
          ${state.gplatesSvgPaths
            .map((d) => `<path d="${d}" fill="none" stroke="#38bdf8" stroke-width="1.15" />`)
            .join('')}
         </g>`
      : '';

  const pointsSvg = state.liveLocalities
    .map((loc) => {
      const cx = ((loc.paleoLng + 180) / 360) * 720;
      const cy = ((90 - loc.paleoLat) / 180) * 360;
      const isFocalMatch =
        loc.cladeId === focal.id ||
        loc.taxonName.toLowerCase().includes(focal.scientificName.split(' ')[0].toLowerCase());
      return `
        <g>
          <circle
            cx="${cx.toFixed(1)}"
            cy="${cy.toFixed(1)}"
            r="${isFocalMatch ? '7.5' : '5'}"
            fill="${isFocalMatch ? '#fb7185' : '#fbbf24'}"
            stroke="#ffffff"
            stroke-width="1.5"
          />
          <text
            x="${(cx + 10).toFixed(1)}"
            y="${(cy + 4).toFixed(1)}"
            fill="${isFocalMatch ? '#ffffff' : '#cbd5e1'}"
            font-size="${isFocalMatch ? '10.5' : '9'}"
            font-weight="${isFocalMatch ? '700' : '500'}"
          >
            ${loc.taxonName} (${loc.ageMa} Ma)
          </text>
        </g>
      `;
    })
    .join('');

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
      <div>
        <h2 style="font-size:1.05rem;">
          🗺️ 2D Paleogeographic Map at ${state.scrubbedAgeMa} Ma &mdash; ${configurationName}
        </h2>
        <p style="font-size:0.8rem;color:var(--text-muted);margin-top:0.2rem;">
          Selected Taxon Context (<strong><em>${focal.scientificName}</em></strong>, ${focal.stratigraphy.earlyAgeMa}–${focal.stratigraphy.lateAgeMa} Ma): ${focal.paleogeographySummary}
        </p>
      </div>
      <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
        <button class="action-pill" id="btn-fetch-pbdb">🔄 Plot Live PBDB Fossils for ${focal.scientificName.split(' ')[0]}</button>
        <button class="action-pill" id="btn-fetch-gplates">🌍 Render Live ${Math.min(750, Math.round(state.scrubbedAgeMa))} Ma GPlates Coastlines</button>
      </div>
    </div>
    <div style="background:#07111e;border:1px solid var(--border-subtle);border-radius:10px;padding:0.75rem;display:flex;flex-direction:column;align-items:center;">
      <svg viewBox="0 0 720 360" style="width:100%;max-height:390px;background:#081629;border-radius:8px;">
        <line x1="0" y1="180" x2="720" y2="180" stroke="#1e293b" stroke-dasharray="4 4" />
        <line x1="0" y1="90" x2="720" y2="90" stroke="#1e293b" stroke-dasharray="2 4" />
        <line x1="0" y1="270" x2="720" y2="270" stroke="#1e293b" stroke-dasharray="2 4" />
        <line x1="360" y1="0" x2="360" y2="360" stroke="#1e293b" stroke-dasharray="2 4" />
        ${mapPolygonsSvg}
        ${gplatesOverlaySvg}
        ${pointsSvg}
      </svg>
    </div>
  `;
}

function renderSisterCladeSplits(): string {
  const activeSplit =
    CANONICAL_SPLITS.find((s) => s.id === state.activeSplitId) ?? CANONICAL_SPLITS[0];

  const splitTabs = CANONICAL_SPLITS.map(
    (s) => `
      <button class="crumb-chip ${s.id === activeSplit.id ? 'active' : ''}" data-select-split="${s.id}">
        ${s.title}
      </button>
    `,
  ).join('');

  const leftNode = CANONICAL_CLADES[activeSplit.leftBranch.cladeId];
  const rightNode = CANONICAL_CLADES[activeSplit.rightBranch.cladeId];

  return `
    <div style="display:flex;flex-direction:column;gap:0.75rem;">
      <div>
        <h2 style="font-size:1.05rem;">⚖️ Major Evolutionary Splits (Sister-Clade Dichotomies)</h2>
        <p style="font-size:0.8rem;color:var(--text-muted);margin-top:0.2rem;">
          Compare key vertebrate and dinosaur sibling lineages side by side, then click either branch to zoom directly into its ancestors and descendants.
        </p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:0.35rem;">${splitTabs}</div>
      <div style="background:var(--bg-primary);border:1px solid var(--border-subtle);border-radius:8px;padding:0.7rem;font-size:0.82rem;">
        <strong>Geological Context (~${activeSplit.divergenceAgeMa} Ma):</strong> ${activeSplit.geologicalContext}
      </div>
      <div class="split-grid">
        <div class="split-branch">
          <div style="display:flex;align-items:center;gap:0.65rem;">
            ${leftNode ? renderTaxonThumbHtml(leftNode, 'split') : ''}
            <h3 style="color:var(--accent-cyan);font-size:0.98rem;">👈 ${activeSplit.leftBranch.label}</h3>
          </div>
          <ul style="padding-left:1.1rem;font-size:0.8rem;line-height:1.5;margin-top:0.45rem;">
            ${activeSplit.leftBranch.keySynapomorphies.map((t) => `<li>${t}</li>`).join('')}
          </ul>
          <p style="font-size:0.78rem;margin-top:0.55rem;"><strong>Key Examples:</strong> ${activeSplit.leftBranch.representativeTaxa.join(', ')}</p>
          <p style="font-size:0.78rem;margin-top:0.3rem;color:var(--accent-emerald);"><strong>Living Descendants:</strong> ${activeSplit.leftBranch.livingDescendants}</p>
          <button class="action-pill" style="margin-top:0.6rem;" data-select-clade="${activeSplit.leftBranch.cladeId}">
            🔭 Zoom Into ${activeSplit.leftBranch.label.split(' ')[0]} &rarr;
          </button>
        </div>
        <div class="split-branch">
          <div style="display:flex;align-items:center;gap:0.65rem;">
            ${rightNode ? renderTaxonThumbHtml(rightNode, 'split') : ''}
            <h3 style="color:var(--accent-amber);font-size:0.98rem;">👉 ${activeSplit.rightBranch.label}</h3>
          </div>
          <ul style="padding-left:1.1rem;font-size:0.8rem;line-height:1.5;margin-top:0.45rem;">
            ${activeSplit.rightBranch.keySynapomorphies.map((t) => `<li>${t}</li>`).join('')}
          </ul>
          <p style="font-size:0.78rem;margin-top:0.55rem;"><strong>Key Examples:</strong> ${activeSplit.rightBranch.representativeTaxa.join(', ')}</p>
          <p style="font-size:0.78rem;margin-top:0.3rem;color:var(--accent-emerald);"><strong>Living Descendants:</strong> ${activeSplit.rightBranch.livingDescendants}</p>
          <button class="action-pill" style="margin-top:0.6rem;" data-select-clade="${activeSplit.rightBranch.cladeId}">
            🔭 Zoom Into ${activeSplit.rightBranch.label.split(' ')[0]} &rarr;
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderLandmarksPopoverInner(focal: CladeNode): string {
  const allPresets = Object.values(CANONICAL_CLADES).filter((c) => Boolean(c.presetLabel));
  const presetCategories: NonNullable<CladeNode['presetCategory']>[] = [
    'Origin & Precambrian',
    'Early Paleozoic (Cambrian–Devonian)',
    'Carboniferous & Permian',
    'Triassic Period',
    'Jurassic Period',
    'Cretaceous Period',
    'Cenozoic & Modern Extant',
  ];

  const matchingPeriodPresets =
    state.periodFilter === 'all'
      ? allPresets
      : allPresets.filter((p) => getCladeGeologicalPeriod(p) === state.periodFilter);

  const queryTrimmed = state.nameQuery.trim();
  const searchMatches =
    queryTrimmed.length > 0
      ? Object.values(CANONICAL_CLADES)
          .filter((n) => matchesSearchQuery(n, queryTrimmed))
          .slice(0, 12)
      : [];

  return `
    <div class="landmarks-popover-header">
      <div>
        <div style="font-size:0.9rem;font-weight:700;color:var(--text-main);">
          ${
            queryTrimmed.length > 0
              ? `🔍 Search Results for "${queryTrimmed}" (${searchMatches.length} local matches)`
              : `⭐ Key Evolutionary Landmarks Across Earth History (${allPresets.length})`
          }
        </div>
        <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.18rem;">
          ${
            queryTrimmed.length > 0
              ? 'Click any lineage below, or press Enter / click Live Lookup to query Paleobiology Database + GBIF.'
              : state.periodFilter === 'all'
                ? 'All geological periods are active. Pick any landmark to focus its lineage and jump the timeline horizon.'
                : `Highlighting <strong style="color:var(--accent-cyan);">${matchingPeriodPresets.length} landmarks</strong> in <strong style="color:var(--accent-amber);">${state.periodFilter}</strong>. Dimmed entries belong to other periods &mdash; click any to jump there and switch the period filter.`
          }
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:0.4rem;">
        ${
          queryTrimmed.length > 0
            ? `<button type="button" class="action-pill" data-trigger-live-lookup="true">🌐 Live PBDB / GBIF Lookup</button>`
            : state.periodFilter !== 'all'
              ? `<button type="button" class="action-pill" id="btn-popover-all-periods">🌍 Show All Periods</button>`
              : ''
        }
        <button type="button" class="action-pill" id="btn-close-landmarks-popover">✕ Close</button>
      </div>
    </div>

    ${
      queryTrimmed.length > 0
        ? `
          <div class="popover-search-results">
            ${
              searchMatches.length === 0
                ? `<div style="font-size:0.8rem;color:var(--text-muted);padding:0.35rem 0;">
                    No local canonical lineage matches "<strong>${queryTrimmed}</strong>". Click <strong>🌐 Live PBDB / GBIF Lookup</strong> or press <strong>Enter</strong> to fetch it live!
                   </div>`
                : searchMatches
                    .map(
                      (m) => `
                        <div class="search-option" data-pick-search="${m.id}">
                          <span><strong><em>${m.scientificName}</em></strong> &mdash; ${m.commonName}</span>
                          <span class="badge">${m.rank} &bull; ${m.stratigraphy.earlyAgeMa}–${m.stratigraphy.lateAgeMa} Ma (${getCladeGeologicalPeriod(m)})</span>
                        </div>
                      `,
                    )
                    .join('')
            }
          </div>
        `
        : ''
    }

    <div class="landmarks-era-grid">
      ${presetCategories
        .map((cat) => {
          const items = allPresets
            .filter((p) => p.presetCategory === cat)
            .filter((p) => !queryTrimmed || matchesSearchQuery(p, queryTrimmed));
          if (queryTrimmed && items.length === 0) return '';

          const activeCountInGroup =
            state.periodFilter === 'all'
              ? items.length
              : items.filter((p) => getCladeGeologicalPeriod(p) === state.periodFilter).length;
          const groupStateClass =
            state.periodFilter === 'all'
              ? ''
              : activeCountInGroup > 0
                ? 'era-active'
                : 'era-dimmed';

          return `
            <div class="landmark-era-group ${groupStateClass}">
              <div class="landmark-era-title">
                <span>${cat}</span>
                <span class="badge">${
                  state.periodFilter === 'all'
                    ? `${items.length}`
                    : `${activeCountInGroup}/${items.length}`
                }</span>
              </div>
              <div class="landmark-chip-list">
                ${items
                  .map((p) => {
                    const itemPeriod = getCladeGeologicalPeriod(p);
                    const isRelevant =
                      state.periodFilter === 'all' || itemPeriod === state.periodFilter;
                    const isSelected = p.id === focal.id;
                    return `
                      <button
                        type="button"
                        class="landmark-chip ${isSelected ? 'active' : ''} ${
                          isRelevant ? 'in-period' : 'out-of-period'
                        }"
                        data-select-landmark="${p.id}"
                        title="${p.commonName} (${p.stratigraphy.period}: ${p.stratigraphy.earlyAgeMa}–${p.stratigraphy.lateAgeMa} Ma)${
                          !isRelevant ? ` — Click to switch Geological Period to ${itemPeriod}` : ''
                        }"
                      >
                        <span>${p.presetLabel}</span>
                        ${
                          !isRelevant
                            ? `<span class="landmark-period-jump-hint">&rarr; ${itemPeriod}</span>`
                            : isSelected
                              ? `<span class="badge">Active</span>`
                              : ''
                        }
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderOmniSearchInlineActions(): string {
  const allPresets = Object.values(CANONICAL_CLADES).filter((c) => Boolean(c.presetLabel));
  const matchingPeriodPresets =
    state.periodFilter === 'all'
      ? allPresets
      : allPresets.filter((p) => getCladeGeologicalPeriod(p) === state.periodFilter);
  const hasQuery = state.nameQuery.trim().length > 0;

  return `
    ${
      hasQuery
        ? `
          <button type="button" class="action-pill" id="btn-clear-search" title="Clear search text">✕</button>
          <button type="button" class="action-pill" id="btn-live-pbdb-search" title="Query Paleobiology Database + GBIF for this taxon">
            🌐 Live Lookup
          </button>
        `
        : ''
    }
    <button
      type="button"
      id="btn-landmarks-popover"
      class="landmarks-trigger-btn"
      popovertarget="landmarks-popover"
      title="Browse ${allPresets.length} curated evolutionary landmarks across Earth history"
    >
      <span>⭐ Landmarks</span>
      <span class="landmarks-trigger-badge">${
        state.periodFilter === 'all'
          ? `${allPresets.length}`
          : `${matchingPeriodPresets.length}/${allPresets.length} ${state.periodFilter}`
      } ▾</span>
    </button>
  `;
}

function renderApp(): void {
  const root = document.getElementById('app');
  if (!root) return;

  const focal =
    CANONICAL_CLADES[state.selectedCladeId] ?? CANONICAL_CLADES['species_tyrannosaurus_rex'];

  let mainStageHtml = '';
  if (state.activeView === 'zoom') mainStageHtml = renderLineageZoomStage(focal);
  else if (state.activeView === 'windows') mainStageHtml = renderLevelMatrix(focal);
  else if (state.activeView === 'map') mainStageHtml = render2dPaleoMap(focal);
  else mainStageHtml = renderSisterCladeSplits();

  const ledger = getProvenanceLedger();
  const activeTimeMatches = Object.values(CANONICAL_CLADES).filter(
    (c) =>
      c.stratigraphy.earlyAgeMa >= state.scrubbedAgeMa &&
      c.stratigraphy.lateAgeMa <= state.scrubbedAgeMa,
  );

  const topBarHtml = `
    <div class="brand-group">
      <span class="brand-title">🦖 Clade Explorer</span>
      ${
        state.statusMessage
          ? `<span class="badge" style="color:var(--accent-emerald);">${state.statusMessage}</span>`
          : `<span class="badge" title="90 connected lineages from 4,200 Ma LUCA to 0 Ma Modern">${Object.keys(CANONICAL_CLADES).length} Lineages</span>`
      }
    </div>

    <div class="omni-search-shell" id="omni-search-box">
      <span class="omni-search-icon" aria-hidden="true">🔍</span>
      <input
        id="input-taxon-name"
        class="omni-search-input"
        type="text"
        placeholder="Search Denisovans, T-rex, Mammoth, LUCA — or click for ⭐ Landmarks..."
        value="${state.nameQuery.replace(/"/g, '&quot;')}"
        aria-label="Search species, genera, families, or focus to open Landmarks"
        autocomplete="off"
      />
      <div class="omni-search-inline-actions" id="omni-search-inline-actions">
        ${renderOmniSearchInlineActions()}
      </div>
      <div id="landmarks-popover" popover="auto" class="landmarks-popover">
        <div id="landmarks-popover-content" style="display:flex;flex-direction:column;gap:0.75rem;">
          ${renderLandmarksPopoverInner(focal)}
        </div>
      </div>
    </div>

    <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;justify-self:end;">
      <nav class="view-switcher" aria-label="Main Stage Mode Toggle">
        <button class="view-btn ${state.activeView === 'zoom' ? 'active' : ''}" data-view="zoom">
          🔭 Lineage Zoom
        </button>
        <button class="view-btn ${state.activeView === 'windows' ? 'active' : ''}" data-view="windows">
          🪟 Level Matrix
        </button>
        <button class="view-btn ${state.activeView === 'map' ? 'active' : ''}" data-view="map">
          🗺️ 2D Geography
        </button>
        <button class="view-btn ${state.activeView === 'splits' ? 'active' : ''}" data-view="splits">
          ⚖️ Key Splits
        </button>
      </nav>
      <button class="action-pill" id="btn-toggle-security">
        🔒 Audit (${ledger.length})
      </button>
    </div>
  `;

  const securityDrawerHtml = state.showSecurityDrawer
    ? `<section style="padding:0.75rem;background:var(--bg-primary);border:1px solid var(--accent-cyan);border-radius:8px;font-size:0.78rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>🔒 Security Allowlist &amp; Provenance Ledger</strong>
          <button class="action-pill" id="btn-clear-cache">🗑️ Clear Local Cache</button>
        </div>
        <div style="color:var(--text-muted);margin-top:0.25rem;">
          CSP Allowlisted Hosts (${ALLOWED_SCIENTIFIC_HOSTS.size}): ${Array.from(ALLOWED_SCIENTIFIC_HOSTS).join(', ')}
        </div>
        <div style="margin-top:0.4rem;">
          ${
            ledger.length === 0
              ? 'Zero external network calls made (running 100% from offline canonical seed).'
              : ledger
                  .slice(0, 8)
                  .map((r) => `<div>[${r.status.toUpperCase()}] ${r.sourceApi} (${r.latencyMs}ms, cache=${r.fromCache}) &mdash; ${r.requestUrl}</div>`)
                  .join('')
          }
        </div>
       </section>`
    : '';

  const timelineHeaderHtml = `
    <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
      <strong>⏳ Earth Timeline:</strong>
      <span style="color:var(--accent-cyan);font-weight:700;">${state.scrubbedAgeMa} Ma</span>
      <select
        id="select-period-filter"
        class="select-pill"
        aria-label="Geological Period Filter"
        style="width:auto;"
      >
        <option value="all" ${state.periodFilter === 'all' ? 'selected' : ''}>🌍 All Earth History (4,200–0 Ma)</option>
        <option value="Precambrian" ${state.periodFilter === 'Precambrian' ? 'selected' : ''}>Precambrian (4,200–541 Ma)</option>
        <option value="Cambrian" ${state.periodFilter === 'Cambrian' ? 'selected' : ''}>Cambrian (541–485 Ma)</option>
        <option value="Ordovician-Silurian" ${state.periodFilter === 'Ordovician-Silurian' ? 'selected' : ''}>Ordovician–Silurian (485–419 Ma)</option>
        <option value="Devonian" ${state.periodFilter === 'Devonian' ? 'selected' : ''}>Devonian (419–359 Ma)</option>
        <option value="Carboniferous" ${state.periodFilter === 'Carboniferous' ? 'selected' : ''}>Carboniferous (359–299 Ma)</option>
        <option value="Permian" ${state.periodFilter === 'Permian' ? 'selected' : ''}>Permian (299–252 Ma)</option>
        <option value="Triassic" ${state.periodFilter === 'Triassic' ? 'selected' : ''}>Triassic (252–201 Ma)</option>
        <option value="Jurassic" ${state.periodFilter === 'Jurassic' ? 'selected' : ''}>Jurassic (201–145 Ma)</option>
        <option value="Cretaceous" ${state.periodFilter === 'Cretaceous' ? 'selected' : ''}>Cretaceous (145–66 Ma)</option>
        <option value="Paleogene-Neogene" ${state.periodFilter === 'Paleogene-Neogene' ? 'selected' : ''}>Paleogene–Neogene (66–2.6 Ma)</option>
        <option value="Quaternary-Modern" ${state.periodFilter === 'Quaternary-Modern' ? 'selected' : ''}>Quaternary &amp; Modern (2.6–0 Ma)</option>
      </select>
      <span style="color:var(--text-muted);font-size:0.75rem;">
        (${activeTimeMatches.length} active at ${state.scrubbedAgeMa} Ma)
      </span>
      <span style="display:inline-flex;align-items:center;gap:0.35rem;margin-left:0.25rem;font-size:0.7rem;">
        <span class="badge badge-emerald" title="Images appear in full color when the taxon existed during the selected period/time">● Color = Extant in Period</span>
        <span class="badge" style="color:#94a3b8;border-color:rgba(148,163,184,0.4);" title="Images appear grayscale when the taxon had not yet evolved at this period/time">⏳ Gray = Not Yet Evolved</span>
        <span class="badge badge-crimson" title="Images appear crimson red when the taxon was already extinct by this period/time">† Red = Extinct by Period</span>
      </span>
    </div>
    <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
      <button class="crumb-chip ${state.scrubbedAgeMa >= 2000 ? 'active' : ''}" data-age-preset="4200">4,200 Ma LUCA</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 541 && state.scrubbedAgeMa > 485 ? 'active' : ''}" data-age-preset="508">508 Ma Cambrian</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 419 && state.scrubbedAgeMa > 358.9 ? 'active' : ''}" data-age-preset="375">375 Ma Tiktaalik</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 298.9 && state.scrubbedAgeMa > 251.9 ? 'active' : ''}" data-age-preset="280">280 Ma Permian</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 251.9 && state.scrubbedAgeMa > 201.4 ? 'active' : ''}" data-age-preset="215">215 Ma Triassic</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 201.4 && state.scrubbedAgeMa > 145 ? 'active' : ''}" data-age-preset="152">152 Ma Jurassic</button>
      <button class="crumb-chip ${state.scrubbedAgeMa <= 145 && state.scrubbedAgeMa >= 66 ? 'active' : ''}" data-age-preset="67">67 Ma Late Cretaceous</button>
      <button class="crumb-chip ${state.scrubbedAgeMa < 2.58 && state.scrubbedAgeMa > 0.01 ? 'active' : ''}" data-age-preset="0.15">0.15 Ma Denisovans</button>
      <button class="crumb-chip ${state.scrubbedAgeMa === 0 ? 'active' : ''}" data-age-preset="0">0 Ma Modern</button>
    </div>
  `;

  // If the user is actively dragging the timeline slider, update surrounding panels in place
  // so the range input never loses pointer capture mid-drag.
  const activeSlider = document.getElementById('timeline-scrubber') as HTMLInputElement | null;
  if (activeSlider && document.activeElement === activeSlider) {
    const topBarEl = root.querySelector('.top-bar');
    const mainStageEl = root.querySelector('.main-stage');
    const timelineHeaderEl = document.getElementById('timeline-header-row');
    if (topBarEl && mainStageEl && timelineHeaderEl) {
      topBarEl.innerHTML = topBarHtml;
      mainStageEl.innerHTML = `${mainStageHtml}${securityDrawerHtml}`;
      timelineHeaderEl.innerHTML = timelineHeaderHtml;
      bindEvents(focal, true);
      observeVisibleTaxonThumbnails();
      return;
    }
  }

  root.innerHTML = `
    <div class="app-shell">
      <header class="top-bar">
        ${topBarHtml}
      </header>

      <main class="main-stage">
        ${mainStageHtml}
        ${securityDrawerHtml}
      </main>

      <footer class="timeline-bar">
        <div id="timeline-header-row" style="display:flex;justify-content:space-between;align-items:center;font-size:0.8rem;flex-wrap:wrap;gap:0.5rem;">
          ${timelineHeaderHtml}
        </div>
        <div class="timeline-slider-row">
          <span class="timeline-endpoint-label">⬅ 4,200 Ma (Origin of Life)</span>
          <input
            type="range"
            min="0"
            max="1000"
            value="${ageMaToSlider(state.scrubbedAgeMa)}"
            class="timeline-slider"
            id="timeline-scrubber"
            aria-label="Geological Time Horizon Scrubber (4,200 Ma Origin of Life on left to 0 Ma Modern Present on right)"
          />
          <span class="timeline-endpoint-label">0 Ma (Modern Present) ➡</span>
        </div>
      </footer>
    </div>
  `;

  bindEvents(focal, false);
  observeVisibleTaxonThumbnails();
}

function positionPopoverFallback(triggerEl: HTMLElement, popoverEl: HTMLElement): void {
  if ('anchorName' in document.documentElement.style) return;
  const rect = triggerEl.getBoundingClientRect();
  const popWidth = Math.min(920, window.innerWidth * 0.94);
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - popWidth - 12));
  const top = Math.min(rect.bottom + 8, window.innerHeight - 120);
  popoverEl.style.position = 'fixed';
  popoverEl.style.inset = 'auto';
  popoverEl.style.top = `${top}px`;
  popoverEl.style.left = `${left}px`;
  popoverEl.style.margin = '0';
}

function openLandmarksPopover(): void {
  const popoverEl = document.getElementById('landmarks-popover') as (HTMLElement & {
    showPopover?: () => void;
  }) | null;
  const anchorEl =
    document.getElementById('omni-search-box') ?? document.getElementById('btn-landmarks-popover');
  if (!popoverEl || !anchorEl) return;
  positionPopoverFallback(anchorEl, popoverEl);
  if (typeof popoverEl.showPopover === 'function') {
    try {
      if (!popoverEl.matches(':popover-open')) {
        popoverEl.showPopover();
      }
    } catch {
      // Ignore if already open
    }
  } else {
    popoverEl.classList.add(':popover-open');
  }
}

function closeLandmarksPopover(): void {
  const popoverEl = document.getElementById('landmarks-popover') as (HTMLElement & {
    hidePopover?: () => void;
  }) | null;
  if (!popoverEl) return;
  if (typeof popoverEl.hidePopover === 'function') {
    try {
      popoverEl.hidePopover();
    } catch {
      // Ignore if already closed
    }
  }
  popoverEl.classList.remove(':popover-open');
}

function bindPopoverInnerEvents(focal: CladeNode): void {
  document.querySelectorAll<HTMLElement>('[data-select-landmark]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.selectLandmark;
      if (id) {
        state.nameQuery = '';
        closeLandmarksPopover();
        selectClade(id, { syncPeriod: true });
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-pick-search]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.pickSearch;
      if (id) {
        state.nameQuery = '';
        closeLandmarksPopover();
        selectClade(id, { syncPeriod: true });
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-trigger-live-lookup]').forEach((el) => {
    el.addEventListener('click', () => {
      void runLiveTaxonLookup(focal);
    });
  });

  document.getElementById('btn-close-landmarks-popover')?.addEventListener('click', () => {
    closeLandmarksPopover();
  });

  document.getElementById('btn-popover-all-periods')?.addEventListener('click', () => {
    state.periodFilter = 'all';
    renderApp();
    openLandmarksPopover();
  });
}

function bindOmniSearchInlineEvents(focal: CladeNode): void {
  document.getElementById('btn-clear-search')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.nameQuery = '';
    const input = document.getElementById('input-taxon-name') as HTMLInputElement | null;
    if (input) {
      input.value = '';
      input.focus();
    }
    const popoverContent = document.getElementById('landmarks-popover-content');
    if (popoverContent) {
      popoverContent.innerHTML = renderLandmarksPopoverInner(focal);
      bindPopoverInnerEvents(focal);
    }
    const inlineActions = document.getElementById('omni-search-inline-actions');
    if (inlineActions) {
      inlineActions.innerHTML = renderOmniSearchInlineActions();
      bindOmniSearchInlineEvents(focal);
    }
    openLandmarksPopover();
  });

  document.getElementById('btn-live-pbdb-search')?.addEventListener('click', () => {
    void runLiveTaxonLookup(focal);
  });
}

async function runLiveTaxonLookup(focal: CladeNode): Promise<void> {
  const query = state.nameQuery.trim() || focal.scientificName;
  closeLandmarksPopover();
  state.statusMessage = `Resolving "${query}" via Local / PBDB / GBIF...`;
  renderApp();
  try {
    const grafted = await fetchAndGraftPbdbTaxon(query);
    if (grafted) {
      state.nameQuery = '';
      state.statusMessage = `Focused on ${grafted.scientificName} (${grafted.rank})!`;
      selectClade(grafted.id, { syncPeriod: true });
    } else {
      state.statusMessage = `No taxon match found for "${query}".`;
      renderApp();
    }
  } catch {
    state.statusMessage = `External lookup offline; using local canonical graph.`;
    renderApp();
  }
}

function bindEvents(focal: CladeNode, skipSliderBind = false): void {
  document.querySelectorAll<HTMLElement>('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeView = (btn.dataset.view as MainStageViewMode) ?? 'zoom';
      renderApp();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-select-clade]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.selectClade;
      if (id) selectClade(id);
    });
  });

  const omniBox = document.getElementById('omni-search-box');
  const landmarksTrigger = document.getElementById('btn-landmarks-popover');
  const landmarksPopover = document.getElementById('landmarks-popover');
  if (omniBox && landmarksPopover) {
    landmarksPopover.addEventListener('beforetoggle', () => {
      positionPopoverFallback(omniBox, landmarksPopover);
    });
    if (!('popover' in HTMLElement.prototype) && landmarksTrigger) {
      landmarksTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        positionPopoverFallback(omniBox, landmarksPopover);
        landmarksPopover.classList.toggle(':popover-open');
      });
    }
  }

  bindPopoverInnerEvents(focal);
  bindOmniSearchInlineEvents(focal);

  document.querySelectorAll<HTMLElement>('[data-select-split]').forEach((el) => {
    el.addEventListener('click', () => {
      if (el.dataset.selectSplit) {
        state.activeSplitId = el.dataset.selectSplit;
        renderApp();
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-age-preset]').forEach((el) => {
    el.addEventListener('click', () => {
      const age = Number(el.dataset.agePreset ?? 67);
      state.scrubbedAgeMa = age;
      state.periodFilter = ageMaToGeologicalPeriod(age);
      renderApp();
    });
  });

  const mrcaSelect = document.getElementById('select-mrca-compare') as HTMLSelectElement | null;
  mrcaSelect?.addEventListener('change', () => {
    state.compareCladeId = mrcaSelect.value;
    renderApp();
  });

  const nameInput = document.getElementById('input-taxon-name') as HTMLInputElement | null;
  // Auto-open the Landmarks & Search popover whenever the user focuses or clicks the search input
  nameInput?.addEventListener('focus', () => {
    openLandmarksPopover();
  });
  nameInput?.addEventListener('click', () => {
    openLandmarksPopover();
  });

  nameInput?.addEventListener('input', () => {
    state.nameQuery = nameInput.value;
    const popoverContent = document.getElementById('landmarks-popover-content');
    if (popoverContent) {
      popoverContent.innerHTML = renderLandmarksPopoverInner(focal);
      bindPopoverInnerEvents(focal);
    }
    const inlineActions = document.getElementById('omni-search-inline-actions');
    if (inlineActions) {
      inlineActions.innerHTML = renderOmniSearchInlineActions();
      bindOmniSearchInlineEvents(focal);
    }
    openLandmarksPopover();
    if (state.activeView === 'windows') {
      const mainStageEl = document.querySelector('.main-stage');
      if (mainStageEl) {
        mainStageEl.innerHTML = renderLevelMatrix(focal);
        mainStageEl.querySelectorAll<HTMLElement>('[data-select-clade]').forEach((el) => {
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = el.dataset.selectClade;
            if (id) selectClade(id);
          });
        });
        observeVisibleTaxonThumbnails();
      }
    }
  });

  nameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLandmarksPopover();
      nameInput.blur();
      return;
    }
    if (e.key === 'Enter' && state.nameQuery.trim()) {
      const localHit = Object.values(CANONICAL_CLADES).find((n) =>
        matchesSearchQuery(n, state.nameQuery),
      );
      if (localHit) {
        state.nameQuery = '';
        closeLandmarksPopover();
        selectClade(localHit.id, { syncPeriod: true });
      } else {
        void runLiveTaxonLookup(focal);
      }
    }
  });

  const periodSelect = document.getElementById('select-period-filter') as HTMLSelectElement | null;
  periodSelect?.addEventListener('change', () => {
    state.periodFilter = periodSelect.value as GeologicalPeriodFilter;
    if (state.periodFilter !== 'all') {
      const [maxAge, minAge] = PERIOD_BOUNDS[state.periodFilter];
      if (getCladeGeologicalPeriod(focal) !== state.periodFilter) {
        const firstPresetInPeriod = Object.values(CANONICAL_CLADES).find(
          (c) => Boolean(c.presetLabel) && getCladeGeologicalPeriod(c) === state.periodFilter,
        );
        if (firstPresetInPeriod) {
          selectClade(firstPresetInPeriod.id, { syncPeriod: true });
          return;
        }
      }
      state.scrubbedAgeMa = Number(((maxAge + minAge) / 2).toFixed(1));
    }
    renderApp();
  });

  if (!skipSliderBind) {
    const slider = document.getElementById('timeline-scrubber') as HTMLInputElement | null;
    slider?.addEventListener('input', () => {
      const nextAge = sliderToAgeMa(Number(slider.value));
      state.scrubbedAgeMa = nextAge;
      state.periodFilter = ageMaToGeologicalPeriod(nextAge);
      renderApp();
    });
  }

  document.getElementById('btn-toggle-security')?.addEventListener('click', () => {
    state.showSecurityDrawer = !state.showSecurityDrawer;
    renderApp();
  });

  document.getElementById('btn-clear-cache')?.addEventListener('click', () => {
    clearScientificCache();
    state.gplatesSvgPaths = [];
    state.statusMessage = 'Cleared local API & grafted taxon cache.';
    renderApp();
  });

  document.getElementById('btn-fetch-pbdb')?.addEventListener('click', async () => {
    try {
      const genusOrTaxon = focal.scientificName.split('(')[0].trim().split(' ')[0];
      const records = await fetchPbdbPaleoLocalities(genusOrTaxon);
      if (records.length > 0) {
        state.liveLocalities = records.slice(0, 30);
        state.statusMessage = `Plotted ${records.length} PBDB fossil localities for ${genusOrTaxon}.`;
      }
      state.showSecurityDrawer = true;
      renderApp();
    } catch {
      state.showSecurityDrawer = true;
      renderApp();
    }
  });

  document.getElementById('btn-fetch-gplates')?.addEventListener('click', async () => {
    try {
      const targetAge = Math.min(750, Math.round(state.scrubbedAgeMa));
      const paths = await fetchGplatesCoastlinesSvgPaths(targetAge);
      state.gplatesSvgPaths = paths;
      state.gplatesAgeMa = targetAge;
      state.statusMessage = `Rendered ${paths.length} GPlates tectonic coastline vectors at ${targetAge} Ma.`;
      state.showSecurityDrawer = true;
      renderApp();
    } catch {
      state.showSecurityDrawer = true;
      renderApp();
    }
  });
}

selectClade(state.selectedCladeId, { syncPeriod: true });
