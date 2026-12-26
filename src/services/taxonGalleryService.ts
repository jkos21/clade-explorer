import type {
  DomainId,
  TaxonGalleryMediaItem,
  TaxonMediaAttribution,
  TaxonNode,
  TaxonomyDatabaseContract,
} from '../domain/contracts.ts';
import {
  isPlaceholderImageUrl,
  normalizeWikimediaImageUrl,
} from '../domain/extinctionInference.ts';
import { taxonomyDatabase } from '../domain/taxonomyDatabase.ts';
import {
  assertAllowedScientificMediaUrl,
  auditedScientificFetch,
} from './scientificApiClient.ts';
import {
  cleanTaxonQueryName,
  fetchTaxonMedia,
  getImmediateTaxonMedia,
  isBundledLocalTaxonImageUrl,
  isNonRepresentativeDiagramUrl,
  registerThumbnailCacheResetListener,
} from './thumbnailService.ts';

// ============================================================================
// TAXON HERO GALLERY RESOLVER (Species, Genus, Family, Clade & Deep Time)
// ============================================================================

export const MAX_GALLERY_ITEMS = 8;
export const MAX_OFFLINE_REPRESENTATIVES = 5;
const MAX_GALLERY_MEMORY_CACHE = 120;
const MAX_TRAVERSAL_VISITED = 80;
const MAX_TRAVERSAL_DEPTH = 6;
const MAX_FULLRES_BYTES = 4_000_000;
const MAX_FULLRES_DIMENSION = 2560;
const MIN_GALLERY_WIDTH = 240;
const MIN_GALLERY_HEIGHT = 180;
const MAX_GALLERY_ASPECT_RATIO = 3.2;

type GalleryDbSlice = Pick<TaxonomyDatabaseContract, 'getChildren' | 'getTaxonById'>;

interface CachedGalleryEntry {
  readonly primaryImageUrl: string;
  readonly items: readonly TaxonGalleryMediaItem[];
}

const galleryMemoryCache = new Map<string, CachedGalleryEntry>();
const pendingGalleryRequests = new Map<string, Promise<readonly TaxonGalleryMediaItem[]>>();

export function clearTaxonGalleryCache(): void {
  galleryMemoryCache.clear();
  pendingGalleryRequests.clear();
}

registerThumbnailCacheResetListener(clearTaxonGalleryCache);

function setBoundedGalleryCache(taxonId: string, entry: CachedGalleryEntry): void {
  if (galleryMemoryCache.has(taxonId)) {
    galleryMemoryCache.delete(taxonId);
  } else if (galleryMemoryCache.size >= MAX_GALLERY_MEMORY_CACHE) {
    const oldestKey = galleryMemoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      galleryMemoryCache.delete(oldestKey);
    }
  }
  galleryMemoryCache.set(taxonId, entry);
}

// ============================================================================
// STRICT API PAYLOAD INTERFACES (NO `any` TYPES)
// ============================================================================

interface InatPhotoPayload {
  id?: number;
  license_code?: string | null;
  attribution?: string | null;
  medium_url?: string | null;
  large_url?: string | null;
  original_url?: string | null;
  url?: string | null;
  native_page_url?: string | null;
}

interface InatTaxonPhotoWrapper {
  photo?: InatPhotoPayload | null;
}

interface InatTaxonPayload {
  id?: number;
  name?: string;
  preferred_common_name?: string | null;
  rank?: string;
  extinct?: boolean;
  iconic_taxon_name?: string | null;
  default_photo?: InatPhotoPayload | null;
  taxon_photos?: InatTaxonPhotoWrapper[] | null;
}

interface InatTaxaResponse {
  results?: InatTaxonPayload[];
}

interface CommonsExtMetadataField {
  value?: string;
}

interface CommonsImageInfoItem {
  url?: string;
  thumburl?: string;
  mime?: string;
  width?: number;
  height?: number;
  size?: number;
  descriptionurl?: string;
  extmetadata?: {
    Artist?: CommonsExtMetadataField;
    LicenseShortName?: CommonsExtMetadataField;
    UsageTerms?: CommonsExtMetadataField;
    NonFree?: CommonsExtMetadataField;
    ImageDescription?: CommonsExtMetadataField;
  };
}

interface CommonsPageItem {
  pageid?: number;
  title?: string;
  imageinfo?: CommonsImageInfoItem[];
}

interface CommonsSearchResponse {
  query?: {
    pages?: CommonsPageItem[] | Record<string, CommonsPageItem>;
  };
}

// ============================================================================
// URL NORMALIZATION, DEDUPLICATION & SCIENTIFIC QUALITY FILTERS
// ============================================================================

const NON_REPRESENTATIVE_GALLERY_PATTERNS: readonly RegExp[] = [
  /(?:^|[\s_/:.-])(?:range_map|distribution|locator|_map|map_of)(?:$|[\s_/:.-])/i,
  /(?:^|[\s_/:.-])(?:cladogram|phylogen\w*|dendrogram|diagram|chart|timeline|stratigraph\w*)(?:$|[\s_/:.-])/i,
  /(?:^|[\s_/:.-])(?:logo|icon|flag|coat_of_arms|stamp|coin|medal|plaque|portrait|statue|bust_of|memorial|grave|signature|autograph)(?:$|[\s_/:.-])/i,
];

function stripHtmlAndDecode(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isAllowedGalleryUrl(rawUrl: string): boolean {
  if (!rawUrl || isPlaceholderImageUrl(rawUrl)) return false;
  if (rawUrl.startsWith('data:image/svg+xml')) return true;
  if (isBundledLocalTaxonImageUrl(rawUrl)) return true;
  try {
    assertAllowedScientificMediaUrl(rawUrl);
    return true;
  } catch {
    return false;
  }
}

function isAllowedRemoteRasterUrl(rawUrl: string): boolean {
  if (!rawUrl || isPlaceholderImageUrl(rawUrl) || rawUrl.startsWith('data:')) {
    return false;
  }
  if (isBundledLocalTaxonImageUrl(rawUrl)) return true;
  try {
    assertAllowedScientificMediaUrl(rawUrl);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns a canonical deduplication key unifying Wikimedia thumbnail steps,
 * `thumb.wikimedia.org` vs `upload.wikimedia.org`, iNaturalist photo size variants,
 * and local bundled taxon paths.
 */
export function getCanonicalMediaDedupeKey(imageUrl: string): string {
  const trimmed = imageUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/svg+xml')) {
    return `silhouette:${trimmed.slice(0, 96)}`;
  }

  const normalized = normalizeWikimediaImageUrl(trimmed);
  if (isBundledLocalTaxonImageUrl(normalized)) {
    const file = normalized.split('/').pop() ?? normalized;
    return `local:${file.toLowerCase()}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return `raw:${normalized.toLowerCase()}`;
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'upload.wikimedia.org' || host === 'thumb.wikimedia.org') {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const isThumb = segments.includes('thumb');
    const lastSeg = segments[segments.length - 1] ?? '';
    const prevSeg = segments[segments.length - 2] ?? '';
    let filename = lastSeg;
    if (isThumb && /^\d+px-/i.test(lastSeg) && prevSeg) {
      filename = prevSeg;
    } else if (/^\d+px-/i.test(lastSeg)) {
      filename = lastSeg.replace(/^\d+px-/i, '');
    }
    const decoded = safeDecodeURIComponent(filename).replace(/\s+/g, '_').toLowerCase();
    return decoded ? `wikimedia:${decoded}` : `wikimedia:${parsed.pathname.toLowerCase()}`;
  }

  if (
    host === 'inaturalist-open-data.s3.amazonaws.com' ||
    host === 'static.inaturalist.org'
  ) {
    const match = parsed.pathname.match(
      /\/photos\/(\d+)\/(?:square|small|medium|large|original)\./i,
    );
    if (match?.[1]) {
      return `inat:${match[1]}`;
    }
    return `inat:${parsed.pathname.toLowerCase()}`;
  }

  return `${host}:${parsed.pathname.toLowerCase()}`;
}

/**
 * Excludes non-organism SVGs, range maps, cladograms, museum plaques, flags,
 * portraits/statues, and other non-representative gallery assets.
 */
export function isNonRepresentativeGalleryAsset(urlOrTitle: string): boolean {
  const trimmed = urlOrTitle.trim();
  if (!trimmed) return true;
  if (isNonRepresentativeDiagramUrl(trimmed)) return true;

  const decoded = safeDecodeURIComponent(trimmed).toLowerCase();
  if (decoded.endsWith('.svg') || decoded.includes('.svg?')) return true;

  for (const pattern of NON_REPRESENTATIVE_GALLERY_PATTERNS) {
    if (pattern.test(decoded)) return true;
  }
  return false;
}

/**
 * Verifies Wikimedia Commons `extmetadata` declares a recognized open license
 * and is not flagged `NonFree`.
 */
export function isRecognizedOpenCommonsLicense(
  licenseShort: string,
  usageTerms: string,
  nonFree: string,
): boolean {
  const nonFreeClean = nonFree.trim().toLowerCase();
  if (nonFreeClean === 'true' || nonFreeClean === '1' || nonFreeClean === 'yes') {
    return false;
  }

  const combined = `${licenseShort} ${usageTerms}`.trim().toLowerCase();
  if (!combined) return false;
  if (
    combined.includes('non-free') ||
    combined.includes('nonfree') ||
    combined.includes('fair use') ||
    combined.includes('all rights reserved')
  ) {
    return false;
  }

  return (
    /\bcc(?:\s|-|$|\d)/i.test(combined) ||
    combined.includes('creative commons') ||
    combined.includes('public domain') ||
    /\bpd(?:\s|-|$)/i.test(combined) ||
    combined.includes('gfdl') ||
    combined.includes('no restrictions') ||
    combined.includes('copyrighted free use') ||
    combined.includes('attribution')
  );
}

function isRasterWikimediaUrl(url: string): boolean {
  const lower = url.split('?')[0]?.toLowerCase() ?? '';
  return (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp')
  );
}

/**
 * Resolves a higher-resolution Wikimedia URL for on-demand full-screen viewing.
 * Prefers raster originals <= 4 MB and <= 2560 px, otherwise steps `/500px-` up to
 * official Wikimedia thumbnail widths (`/1280px-` or `/960px-`).
 */
export function resolveWikimediaFullResUrl(
  thumb500Url: string,
  origUrl?: string,
  width?: number,
  height?: number,
  byteSize?: number,
): string {
  const normalizedThumb = normalizeWikimediaImageUrl(thumb500Url);
  const safeThumb = isAllowedRemoteRasterUrl(normalizedThumb) ? normalizedThumb : '';

  if (origUrl) {
    const normalizedOrig = normalizeWikimediaImageUrl(origUrl);
    const maxDim = Math.max(width ?? 0, height ?? 0);
    const validBytes = typeof byteSize === 'number' && byteSize > 0 && byteSize <= MAX_FULLRES_BYTES;
    const validDims = maxDim > 0 && maxDim <= MAX_FULLRES_DIMENSION;
    if (
      isRasterWikimediaUrl(normalizedOrig) &&
      validBytes &&
      validDims &&
      isAllowedRemoteRasterUrl(normalizedOrig)
    ) {
      return normalizedOrig;
    }
  }

  if (!safeThumb) return '';
  if (safeThumb.includes('/500px-')) {
    const naturalWidth = width ?? 0;
    if (naturalWidth >= 1280) {
      const candidate = safeThumb.replace(/(\/thumb\/.+?)\/500px-/, '$1/1280px-');
      if (isAllowedRemoteRasterUrl(candidate)) return candidate;
    }
    if (naturalWidth >= 960) {
      const candidate = safeThumb.replace(/(\/thumb\/.+?)\/500px-/, '$1/960px-');
      if (isAllowedRemoteRasterUrl(candidate)) return candidate;
    }
  }

  return safeThumb;
}

function resolveInatLargeUrl(photo: InatPhotoPayload, fallbackMediumUrl: string): string {
  const candidates: string[] = [];
  if (typeof photo.large_url === 'string' && photo.large_url.trim()) {
    candidates.push(photo.large_url.trim());
  }
  if (fallbackMediumUrl.includes('/medium.')) {
    candidates.push(fallbackMediumUrl.replace('/medium.', '/large.'));
  }
  for (const candidate of candidates) {
    if (isAllowedRemoteRasterUrl(candidate)) return candidate;
  }
  return fallbackMediumUrl;
}

function isInatIconicTaxonCompatible(
  domain: DomainId,
  iconicTaxonName: string | null | undefined,
): boolean {
  if (!iconicTaxonName || domain === 'ROOT') return true;
  const iconic = iconicTaxonName.trim().toLowerCase();
  if (!iconic) return true;

  const isPlant = iconic === 'plantae';
  const isFungi = iconic === 'fungi';
  const isProtist = iconic === 'chromista' || iconic === 'protozoa';
  const isAnimal =
    iconic === 'animalia' ||
    iconic === 'mammalia' ||
    iconic === 'aves' ||
    iconic === 'reptilia' ||
    iconic === 'amphibia' ||
    iconic === 'actinopterygii' ||
    iconic === 'insecta' ||
    iconic === 'arachnida' ||
    iconic === 'mollusca';

  if (domain === 'ANIMAL') return !isPlant && !isFungi && !isProtist;
  if (domain === 'PLANT') return isPlant;
  if (domain === 'FUNGI') return isFungi;
  if (domain === 'PROTIST') return isProtist;
  if (domain === 'BACTERIA' || domain === 'ARCHAEA') {
    return !isAnimal && !isPlant && !isFungi;
  }
  return true;
}

function isSpeciesLevelRank(rank: TaxonNode['rank']): boolean {
  return rank === 'species' || rank === 'subspecies';
}

function buildRepresentativeCaption(taxon: TaxonNode): string {
  const label = taxon.commonName?.trim()
    ? `${taxon.scientificName} (${taxon.commonName.trim()})`
    : taxon.scientificName;
  return `Representative: ${label}`;
}

function toGalleryItemFromMedia(
  media: TaxonMediaAttribution,
  id: string,
  extra?: Partial<Pick<TaxonGalleryMediaItem, 'fullImageUrl' | 'caption' | 'representativeTaxon'>>,
): TaxonGalleryMediaItem {
  const normalizedUrl =
    media.isSilhouette || media.imageUrl.startsWith('data:image/svg+xml')
      ? media.imageUrl
      : normalizeWikimediaImageUrl(media.imageUrl);
  const fullImageUrl =
    extra?.fullImageUrl && isAllowedRemoteRasterUrl(extra.fullImageUrl)
      ? extra.fullImageUrl
      : !media.isSilhouette && normalizedUrl.includes('/500px-')
        ? normalizedUrl
        : undefined;

  return {
    id,
    imageUrl: normalizedUrl,
    source: media.source,
    license: media.license,
    attribution: media.attribution,
    ...(media.sourcePageUrl ? { sourcePageUrl: media.sourcePageUrl } : {}),
    ...(media.isSilhouette !== undefined ? { isSilhouette: media.isSilhouette } : {}),
    ...(media.objectPosition ? { objectPosition: media.objectPosition } : {}),
    ...(media.heroObjectPosition ? { heroObjectPosition: media.heroObjectPosition } : {}),
    ...(fullImageUrl ? { fullImageUrl } : {}),
    ...(extra?.caption ? { caption: extra.caption } : {}),
    ...(extra?.representativeTaxon ? { representativeTaxon: extra.representativeTaxon } : {}),
  };
}

function collectRoundRobinDescendants(
  rootTaxon: TaxonNode,
  db: GalleryDbSlice,
  seenDedupeKeys: Set<string>,
  limit: number,
): TaxonGalleryMediaItem[] {
  if (isSpeciesLevelRank(rootTaxon.rank) || limit <= 0) {
    return [];
  }

  const directChildren = db.getChildren(rootTaxon.id);
  if (directChildren.length === 0) return [];

  interface BranchQueueItem {
    readonly node: TaxonNode;
    readonly depth: number;
  }

  const visitedIds = new Set<string>([rootTaxon.id]);
  const branchQueues: BranchQueueItem[][] = [];
  // Enforce extinct-only descendant sampling for extinct clades, except LUCA/ROOT
  // whose descendants comprise all living domains of cellular life.
  const enforceExtinctOnly =
    rootTaxon.isExtinct && rootTaxon.id !== 'luca' && rootTaxon.domain !== 'ROOT';

  for (const child of directChildren) {
    if (visitedIds.has(child.id)) continue;
    visitedIds.add(child.id);
    if (enforceExtinctOnly && !child.isExtinct) continue;
    branchQueues.push([{ node: child, depth: 1 }]);
  }

  const results: TaxonGalleryMediaItem[] = [];
  let madeProgress = true;

  while (
    results.length < limit &&
    visitedIds.size < MAX_TRAVERSAL_VISITED &&
    madeProgress
  ) {
    madeProgress = false;
    for (const queue of branchQueues) {
      if (results.length >= limit || visitedIds.size >= MAX_TRAVERSAL_VISITED) {
        break;
      }

      while (queue.length > 0) {
        const entry = queue.shift()!;
        const candidate = entry.node;

        // Expand children for deeper exploration even if this clade has no raster photo itself
        if (entry.depth < MAX_TRAVERSAL_DEPTH && visitedIds.size < MAX_TRAVERSAL_VISITED) {
          const grandChildren = db.getChildren(candidate.id);
          for (const gc of grandChildren) {
            if (visitedIds.has(gc.id)) continue;
            if (enforceExtinctOnly && !gc.isExtinct) continue;
            visitedIds.add(gc.id);
            queue.push({ node: gc, depth: entry.depth + 1 });
          }
        }

        const media = getImmediateTaxonMedia(candidate, candidate.ancestorPathIds);
        const isSilhouette =
          Boolean(media.isSilhouette) || media.imageUrl.startsWith('data:image/svg+xml');
        if (isSilhouette || !isAllowedRemoteRasterUrl(media.imageUrl)) {
          continue;
        }

        const dedupeKey = getCanonicalMediaDedupeKey(media.imageUrl);
        if (!dedupeKey || seenDedupeKeys.has(dedupeKey)) {
          continue;
        }
        seenDedupeKeys.add(dedupeKey);

        results.push(
          toGalleryItemFromMedia(media, `rep:${candidate.id}`, {
            caption: buildRepresentativeCaption(candidate),
            representativeTaxon: {
              id: candidate.id,
              scientificName: candidate.scientificName,
              commonName: candidate.commonName,
              isExtinct: candidate.isExtinct,
            },
          }),
        );
        madeProgress = true;
        break; // Yield turn to next daughter branch for round-robin diversity
      }
    }
  }

  return results;
}

// ============================================================================
// SYNCHRONOUS OFFLINE GALLERY BUILDER
// ============================================================================

/**
 * Synchronously builds the immediate offline hero gallery for any taxon rank:
 * - Slide 0: Focal taxon's primary hero media (or immediate CC0 SVG silhouette, CLS = 0)
 * - For ranks above species/subspecies: round-robin representative descendant slides
 *   from distinct daughter branches (respecting extinct-clade isolation).
 */
export function getImmediateTaxonGallery(
  taxon: TaxonNode,
  db: GalleryDbSlice = taxonomyDatabase,
): readonly TaxonGalleryMediaItem[] {
  const primaryMedia = getImmediateTaxonMedia(taxon, taxon.ancestorPathIds);
  const seenKeys = new Set<string>();
  const primaryIsSilhouette =
    Boolean(primaryMedia.isSilhouette) || primaryMedia.imageUrl.startsWith('data:image/svg+xml');

  const primaryItem = toGalleryItemFromMedia(primaryMedia, `primary:${taxon.id}`);
  if (!primaryIsSilhouette) {
    const key = getCanonicalMediaDedupeKey(primaryItem.imageUrl);
    if (key) seenKeys.add(key);
  }

  const descendants = collectRoundRobinDescendants(
    taxon,
    db,
    seenKeys,
    MAX_OFFLINE_REPRESENTATIVES,
  );

  if (primaryIsSilhouette && descendants.length > 0) {
    return descendants.slice(0, MAX_GALLERY_ITEMS);
  }

  return [primaryItem, ...descendants].slice(0, MAX_GALLERY_ITEMS);
}

// ============================================================================
// ONLINE OPEN-LICENSE GALLERY FETCHERS (iNaturalist + Wikimedia Commons)
// ============================================================================

function toInatGalleryItem(
  photo: InatPhotoPayload | null | undefined,
  idPrefix: string,
  extra?: Partial<Pick<TaxonGalleryMediaItem, 'caption' | 'representativeTaxon'>>,
): TaxonGalleryMediaItem | null {
  if (!photo) return null;
  const licenseCode =
    typeof photo.license_code === 'string' ? photo.license_code.trim() : '';
  if (!licenseCode) return null;

  const mediumRaw = typeof photo.medium_url === 'string' ? photo.medium_url.trim() : '';
  const baseRaw = typeof photo.url === 'string' ? photo.url.trim() : '';
  const mediumUrl = mediumRaw || (baseRaw ? baseRaw.replace('/square.', '/medium.') : '');
  if (!mediumUrl || !isAllowedRemoteRasterUrl(mediumUrl) || isNonRepresentativeGalleryAsset(mediumUrl)) {
    return null;
  }

  const fullImageUrl = resolveInatLargeUrl(photo, mediumUrl);
  const license = licenseCode.toUpperCase();
  const attribution =
    (typeof photo.attribution === 'string' && stripHtmlAndDecode(photo.attribution)) ||
    `iNaturalist (${license})`;
  const sourcePageUrl =
    typeof photo.native_page_url === 'string' &&
    photo.native_page_url.startsWith('https://')
      ? photo.native_page_url
      : undefined;

  return {
    id: `${idPrefix}:${photo.id ?? getCanonicalMediaDedupeKey(mediumUrl)}`,
    imageUrl: mediumUrl,
    fullImageUrl,
    source: 'iNaturalist',
    license,
    attribution,
    ...(sourcePageUrl ? { sourcePageUrl } : {}),
    isSilhouette: false,
    ...(extra?.caption ? { caption: extra.caption } : {}),
    ...(extra?.representativeTaxon ? { representativeTaxon: extra.representativeTaxon } : {}),
  };
}

async function fetchInaturalistGalleryItems(
  taxon: TaxonNode,
  signal?: AbortSignal,
): Promise<{ direct: TaxonGalleryMediaItem[]; representatives: TaxonGalleryMediaItem[] }> {
  const direct: TaxonGalleryMediaItem[] = [];
  const representatives: TaxonGalleryMediaItem[] = [];
  if (taxon.isExtinct || taxon.domain === 'ROOT') {
    return { direct, representatives };
  }

  const cleanSci = taxon.scientificName.split('(')[0]?.trim() || taxon.scientificName.trim();
  if (!cleanSci) return { direct, representatives };

  try {
    const searchUrl = `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanSci)}&per_page=5`;
    const { data } = await auditedScientificFetch<InatTaxaResponse>(
      'iNaturalist',
      searchUrl,
      'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
      signal ? { signal } : undefined,
    );

    const normalizedTarget = cleanSci.toLowerCase();
    const matched = (data.results ?? []).find((item) => {
      const nameMatch = (item.name ?? '').trim().toLowerCase() === normalizedTarget;
      return nameMatch && isInatIconicTaxonCompatible(taxon.domain, item.iconic_taxon_name);
    });

    const inatId = matched?.id;
    if (!inatId || inatId <= 0) {
      return { direct, representatives };
    }

    const detailUrl = `https://api.inaturalist.org/v1/taxa/${inatId}`;
    const detailRes = await auditedScientificFetch<InatTaxaResponse>(
      'iNaturalist',
      detailUrl,
      'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
      signal ? { signal } : undefined,
    );
    const detailTaxon = detailRes.data.results?.[0];

    const defaultItem = toInatGalleryItem(detailTaxon?.default_photo, `inat:${inatId}:default`);
    if (defaultItem) direct.push(defaultItem);

    for (const wrapper of detailTaxon?.taxon_photos ?? []) {
      const item = toInatGalleryItem(wrapper?.photo, `inat:${inatId}:photo`);
      if (item) direct.push(item);
      if (direct.length >= MAX_GALLERY_ITEMS) break;
    }

    if (!isSpeciesLevelRank(taxon.rank) && direct.length < 5) {
      const repUrl = `https://api.inaturalist.org/v1/taxa?taxon_id=${inatId}&rank=species&per_page=8`;
      const repRes = await auditedScientificFetch<InatTaxaResponse>(
        'iNaturalist',
        repUrl,
        'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
        signal ? { signal } : undefined,
      );
      for (const sp of repRes.data.results ?? []) {
        const spName = sp.name?.trim();
        if (!spName || !isInatIconicTaxonCompatible(taxon.domain, sp.iconic_taxon_name)) {
          continue;
        }
        const common = sp.preferred_common_name?.trim() || null;
        const label = common ? `${spName} (${common})` : spName;
        const item = toInatGalleryItem(sp.default_photo, `inat-rep:${sp.id ?? spName}`, {
          caption: `Representative: ${label}`,
          representativeTaxon: {
            scientificName: spName,
            commonName: common,
            isExtinct: sp.extinct === true,
          },
        });
        if (item) representatives.push(item);
        if (representatives.length >= MAX_OFFLINE_REPRESENTATIVES) break;
      }
    }
  } catch {
    // Gracefully retain offline/Wikimedia slides on network error or abort
  }

  return { direct, representatives };
}

async function fetchWikimediaCommonsGalleryItems(
  taxon: TaxonNode,
  signal?: AbortSignal,
): Promise<TaxonGalleryMediaItem[]> {
  const cleanSci = taxon.scientificName.split('(')[0]?.trim() || taxon.scientificName.trim();
  const wikiTitle = cleanTaxonQueryName(taxon.scientificName, taxon.id).trim();
  if (!cleanSci && !wikiTitle) return [];

  const searchQuery =
    wikiTitle && wikiTitle.toLowerCase() !== cleanSci.toLowerCase()
      ? `"${cleanSci}" OR "${wikiTitle}"`
      : `"${cleanSci}"`;

  try {
    const params = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: searchQuery,
      gsrnamespace: '6',
      gsrlimit: '12',
      prop: 'imageinfo',
      iiprop: 'url|mime|size|extmetadata',
      iiurlwidth: '500',
      format: 'json',
      formatversion: '2',
      origin: '*',
    });
    const url = `https://commons.wikimedia.org/w/api.php?${params.toString()}`;
    const { data } = await auditedScientificFetch<CommonsSearchResponse>(
      'WikimediaCommons',
      url,
      'CC BY-SA / CC BY / Public Domain (Wikimedia Commons Free Media)',
      signal ? { signal } : undefined,
    );

    const rawPages = data.query?.pages ?? [];
    const pages = Array.isArray(rawPages) ? rawPages : Object.values(rawPages);
    const items: TaxonGalleryMediaItem[] = [];

    for (const page of pages) {
      const title = page.title ?? '';
      if (isNonRepresentativeGalleryAsset(title)) continue;

      const info = page.imageinfo?.[0];
      if (!info) continue;

      const mime = (info.mime ?? '').toLowerCase();
      if (!mime.includes('jpeg') && !mime.includes('png') && !mime.includes('webp')) {
        continue;
      }

      const width = info.width ?? 0;
      const height = info.height ?? 0;
      if (width < MIN_GALLERY_WIDTH || height < MIN_GALLERY_HEIGHT) {
        continue;
      }
      const ratio = Math.max(width / height, height / width);
      if (ratio > MAX_GALLERY_ASPECT_RATIO) {
        continue;
      }

      const ext = info.extmetadata;
      const licenseShort = stripHtmlAndDecode(ext?.LicenseShortName?.value ?? '');
      const usageTerms = stripHtmlAndDecode(ext?.UsageTerms?.value ?? '');
      const nonFree = stripHtmlAndDecode(ext?.NonFree?.value ?? '');
      if (!isRecognizedOpenCommonsLicense(licenseShort, usageTerms, nonFree)) {
        continue;
      }

      const thumbRaw = info.thumburl ?? '';
      const origRaw = info.url ?? '';
      const normalizedThumb = normalizeWikimediaImageUrl(thumbRaw || origRaw);
      if (
        !normalizedThumb ||
        !isAllowedRemoteRasterUrl(normalizedThumb) ||
        isNonRepresentativeGalleryAsset(normalizedThumb)
      ) {
        continue;
      }

      const fullImageUrl = resolveWikimediaFullResUrl(
        normalizedThumb,
        origRaw,
        width,
        height,
        info.size,
      );
      const artist = stripHtmlAndDecode(ext?.Artist?.value ?? '');
      const desc = stripHtmlAndDecode(ext?.ImageDescription?.value ?? '');
      const caption =
        desc.length > 0
          ? desc.length > 140
            ? `${desc.slice(0, 137).trimEnd()}…`
            : desc
          : undefined;

      items.push({
        id: `commons:${page.pageid ?? getCanonicalMediaDedupeKey(normalizedThumb)}`,
        imageUrl: normalizedThumb,
        ...(fullImageUrl ? { fullImageUrl } : {}),
        source: 'WikimediaCommons',
        license: licenseShort || 'Wikimedia Commons',
        attribution: artist || 'Wikimedia Commons Contributor',
        ...(typeof info.descriptionurl === 'string' &&
        info.descriptionurl.startsWith('https://')
          ? { sourcePageUrl: info.descriptionurl }
          : {}),
        isSilhouette: false,
        ...(caption ? { caption } : {}),
      });
    }

    return items;
  } catch {
    return [];
  }
}

function mergeGallerySlides(
  primaryItem: TaxonGalleryMediaItem,
  offlineReps: readonly TaxonGalleryMediaItem[],
  directOnline: readonly TaxonGalleryMediaItem[],
  onlineReps: readonly TaxonGalleryMediaItem[],
): readonly TaxonGalleryMediaItem[] {
  const seenKeys = new Set<string>();
  const primaryIsSilhouette =
    Boolean(primaryItem.isSilhouette) ||
    primaryItem.imageUrl.startsWith('data:image/svg+xml');

  const merged: TaxonGalleryMediaItem[] = [];

  const pushIfUnique = (item: TaxonGalleryMediaItem): void => {
    if (merged.length >= MAX_GALLERY_ITEMS) return;
    if (!isAllowedGalleryUrl(item.imageUrl)) return;
    const isSil =
      Boolean(item.isSilhouette) || item.imageUrl.startsWith('data:image/svg+xml');
    if (isSil) return;
    const key = getCanonicalMediaDedupeKey(item.imageUrl);
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);
    merged.push(item);
  };

  if (!primaryIsSilhouette) {
    pushIfUnique(primaryItem);
  }

  // Interleave direct taxon photos and representative descendants for balanced higher-rank galleries
  const repPool: TaxonGalleryMediaItem[] = [...offlineReps, ...onlineReps];
  const maxLen = Math.max(directOnline.length, repPool.length);
  for (let i = 0; i < maxLen && merged.length < MAX_GALLERY_ITEMS; i += 1) {
    const directItem = directOnline[i];
    if (directItem) pushIfUnique(directItem);
    const repItem = repPool[i];
    if (repItem) pushIfUnique(repItem);
  }

  if (merged.length === 0) {
    return [primaryItem];
  }

  return merged;
}

export interface FetchTaxonGalleryOptions {
  signal?: AbortSignal;
  db?: GalleryDbSlice;
}

/**
 * Fetches and caches an open-license multi-image gallery for any taxon rank.
 * - Anchors Slide 0 to the focal taxon's primary hero media (`fetchTaxonMedia`).
 * - Immediately includes round-robin descendant representatives for higher clades.
 * - Enriches extant taxa with iNaturalist `taxon_photos` + representative species AND
 *   Wikimedia Commons; skips unvetted iNaturalist expansion for extinct taxa.
 */
export async function fetchTaxonGallery(
  taxon: TaxonNode,
  options?: FetchTaxonGalleryOptions,
): Promise<readonly TaxonGalleryMediaItem[]> {
  const signal = options?.signal;
  const customDb = options?.db;
  const db = customDb ?? taxonomyDatabase;
  const immediatePrimary = getImmediateTaxonMedia(taxon, taxon.ancestorPathIds);

  if (!customDb) {
    const cached = galleryMemoryCache.get(taxon.id);
    if (cached && cached.primaryImageUrl === immediatePrimary.imageUrl) {
      return cached.items;
    }

    const inflight = pendingGalleryRequests.get(taxon.id);
    if (inflight) {
      return inflight;
    }
  }

  const runFetch = async (): Promise<readonly TaxonGalleryMediaItem[]> => {
    const resolvedPrimaryMedia = await fetchTaxonMedia(taxon, signal);
    const primaryItem = toGalleryItemFromMedia(resolvedPrimaryMedia, `primary:${taxon.id}`);

    const offlineSeen = new Set<string>();
    const primaryIsSil =
      Boolean(primaryItem.isSilhouette) ||
      primaryItem.imageUrl.startsWith('data:image/svg+xml');
    if (!primaryIsSil) {
      const k = getCanonicalMediaDedupeKey(primaryItem.imageUrl);
      if (k) offlineSeen.add(k);
    }

    const offlineReps = collectRoundRobinDescendants(
      taxon,
      db,
      offlineSeen,
      MAX_OFFLINE_REPRESENTATIVES,
    );

    const [inatResult, commonsItems] = await Promise.all([
      fetchInaturalistGalleryItems(taxon, signal),
      fetchWikimediaCommonsGalleryItems(taxon, signal),
    ]);

    const directOnline: TaxonGalleryMediaItem[] = [
      ...commonsItems,
      ...inatResult.direct,
    ];

    const finalSlides = mergeGallerySlides(
      primaryItem,
      offlineReps,
      directOnline,
      inatResult.representatives,
    );

    if (!customDb && !signal?.aborted) {
      setBoundedGalleryCache(taxon.id, {
        primaryImageUrl: immediatePrimary.imageUrl,
        items: finalSlides,
      });
    }

    return finalSlides;
  };

  if (customDb) {
    return runFetch();
  }

  const promise = runFetch();
  pendingGalleryRequests.set(taxon.id, promise);
  try {
    return await promise;
  } finally {
    pendingGalleryRequests.delete(taxon.id);
  }
}
