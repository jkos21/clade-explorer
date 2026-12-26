import { getOfflineFallbackThumbnail } from '../data/taxonSilhouettes.ts';
import type {
  TaxonMediaAttribution,
  TaxonMediaSource,
  TaxonNode,
  TaxonRankId,
} from '../domain/contracts.ts';
import {
  isPlaceholderImageUrl,
  normalizeWikimediaImageUrl,
} from '../domain/extinctionInference.ts';
import type {
  CladeNode,
  StratigraphicInterval,
  TaxonomicRank,
  TaxonMediaThumbnail,
} from '../types/lineage.ts';
import {
  assertAllowedScientificMediaUrl,
  auditedScientificFetch,
  fetchPhylopicSilhouette,
} from './scientificApiClient.ts';

// ============================================================================
// OPEN-LICENSE THUMBNAIL RESOLVER (Wikipedia / Wikimedia + PhyloPic + CC0 SVG)
// ============================================================================

const STORAGE_KEY_THUMBNAILS = 'clade_explorer_thumbnails_v3';
const LEGACY_STORAGE_KEY_THUMBNAILS_V2 = 'clade_explorer_thumbnails_v2';
const LEGACY_STORAGE_KEY_THUMBNAILS_V1 = 'clade_explorer_thumbnails_v1';
const THUMB_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7-day TTL for resolved thumbnails
const MAX_LOCAL_STORAGE_THUMBS = 160;
const MAX_MEMORY_THUMBS = 400;

const thumbnailMemoryCache = new Map<string, TaxonMediaThumbnail>();
const pendingThumbnailPromises = new Map<string, Promise<TaxonMediaThumbnail>>();

const DEFAULT_STRATIGRAPHY: StratigraphicInterval = {
  era: 'Cenozoic',
  period: 'Quaternary',
  epoch: 'Holocene',
  stage: 'Modern',
  earlyAgeMa: 0,
  lateAgeMa: 0,
  icsColorHex: '#38bdf8',
};

export const WIKI_TITLE_OVERRIDES: Record<string, string> = {
  // Legacy underscore IDs
  root_luca: 'Last universal common ancestor',
  domain_bacteria: 'Bacteria',
  genus_cyanobacteria: 'Cyanobacteria',
  domain_eukaryota: 'Eukaryote',
  kingdom_metazoa: 'Animal',
  clade_bilateria: 'Bilateria',
  phylum_arthropoda: 'Arthropod',
  genus_paradoxides: 'Paradoxides',
  phylum_chordata: 'Chordate',
  subphylum_vertebrata: 'Vertebrate',
  species_otodus_megalodon: 'Megalodon',
  clade_gnathostomata: 'Gnathostomata',
  clade_osteichthyes: 'Osteichthyes',
  class_sarcopterygii: 'Sarcopterygii',
  species_latimeria_chalumnae: 'West Indian Ocean coelacanth',
  genus_tiktaalik: 'Tiktaalik',
  superclass_tetrapoda: 'Tetrapod',
  clade_amniota: 'Amniote',
  clade_synapsida: 'Synapsid',
  genus_dimetrodon: 'Dimetrodon',
  clade_therapsida: 'Therapsid',
  clade_cynodontia: 'Cynodont',
  class_mammalia: 'Mammal',
  species_mammuthus_primigenius: 'Woolly mammoth',
  species_smilodon_fatalis: 'Smilodon',
  order_primates: 'Primate',
  family_hominidae: 'Hominidae',
  genus_gorilla: 'Gorilla',
  genus_pan: 'Chimpanzee',
  genus_australopithecus: 'Australopithecus afarensis',
  genus_homo: 'Homo',
  species_homo_habilis: 'Homo habilis',
  species_homo_floresiensis: 'Homo floresiensis',
  species_homo_heidelbergensis: 'Homo heidelbergensis',
  species_homo_denisova: 'Denisovan',
  species_homo_neanderthalensis: 'Neanderthal',
  species_homo_sapiens: 'Human',
  clade_sauropsida: 'Sauropsida',
  clade_diapsida: 'Diapsid',
  clade_lepidosauria: 'Lepidosauria',
  species_sphenodon_punctatus: 'Tuatara',
  clade_archosauria: 'Archosaur',
  clade_pseudosuchia: 'Pseudosuchia',
  species_alligator_mississippiensis: 'American alligator',
  clade_avemetatarsalia: 'Avemetatarsalia',
  clade_dinosauria: 'Dinosaur',
  order_ornithischia: 'Ornithischia',
  species_triceratops_horridus: 'Triceratops',
  species_stegosaurus_stenops: 'Stegosaurus',
  species_edmontosaurus_annectens: 'Edmontosaurus',
  order_saurischia: 'Saurischia',
  suborder_sauropodomorpha: 'Sauropodomorpha',
  species_brachiosaurus_altithorax: 'Brachiosaurus',
  suborder_theropoda: 'Theropoda',
  superfamily_tyrannosauroidea: 'Tyrannosauroidea',
  family_tyrannosauridae: 'Tyrannosauridae',
  subfamily_tyrannosaurinae: 'Tyrannosaurinae',
  genus_tyrannosaurus: 'Tyrannosaurus',
  species_tyrannosaurus_rex: 'Tyrannosaurus',
  genus_tarbosaurus: 'Tarbosaurus',
  species_tarbosaurus_bataar: 'Tarbosaurus',
  genus_albertosaurus: 'Albertosaurus',
  clade_maniraptora: 'Maniraptora',
  family_dromaeosauridae: 'Dromaeosauridae',
  species_velociraptor_mongoliensis: 'Velociraptor',
  clade_avialae: 'Avialae',
  genus_archaeopteryx: 'Archaeopteryx',
  class_aves: 'Bird',
  species_falco_peregrinus: 'Peregrine falcon',

  // Canonical kebab-case IDs
  luca: 'Last universal common ancestor',
  'cellular-organisms': 'Organism',
  bacteria: 'Bacteria',
  cyanobacteria: 'Cyanobacteria',
  'escherichia-coli': 'Escherichia coli',
  archaea: 'Archaea',
  lokiarchaeota: 'Lokiarchaeota',
  eukaryota: 'Eukaryote',
  metazoa: 'Animal',
  bilateria: 'Bilateria',
  arthropoda: 'Arthropod',
  trilobita: 'Trilobite',
  paradoxides: 'Paradoxides',
  'apis-mellifera': 'Western honey bee',
  chordata: 'Chordate',
  vertebrata: 'Vertebrate',
  'otodus-megalodon': 'Megalodon',
  gnathostomata: 'Gnathostomata',
  osteichthyes: 'Osteichthyes',
  sarcopterygii: 'Sarcopterygii',
  actinistia: 'Coelacanth',
  'tiktaalik-roseae': 'Tiktaalik',
  tetrapoda: 'Tetrapod',
  amniota: 'Amniote',
  synapsida: 'Synapsid',
  'dimetrodon-grandis': 'Dimetrodon',
  therapsida: 'Therapsid',
  cynodontia: 'Cynodont',
  mammalia: 'Mammal',
  'bradypus-variegatus': 'Brown-throated sloth',
  'balaenoptera-musculus': 'Blue whale',
  'mammuthus-primigenius': 'Woolly mammoth',
  'smilodon-fatalis': 'Smilodon',
  primates: 'Primate',
  hominidae: 'Hominidae',
  gorillini: 'Gorilla',
  pan: 'Chimpanzee',
  'australopithecus-afarensis': 'Australopithecus afarensis',
  homo: 'Homo',
  'homo-habilis': 'Homo habilis',
  'homo-floresiensis': 'Homo floresiensis',
  'homo-heidelbergensis': 'Homo heidelbergensis',
  'homo-denisova': 'Denisovan',
  'homo-neanderthalensis': 'Neanderthal',
  'homo-sapiens': 'Human',
  sauropsida: 'Sauropsida',
  lepidosauria: 'Lepidosauria',
  'sphenodon-punctatus': 'Tuatara',
  archosauria: 'Archosaur',
  pseudosuchia: 'Pseudosuchia',
  'alligator-mississippiensis': 'American alligator',
  dinosauria: 'Dinosaur',
  ornithischia: 'Ornithischia',
  'triceratops-horridus': 'Triceratops',
  'stegosaurus-stenops': 'Stegosaurus',
  'edmontosaurus-annectens': 'Edmontosaurus',
  sauropodomorpha: 'Sauropodomorpha',
  'brachiosaurus-altithorax': 'Brachiosaurus',
  theropoda: 'Theropoda',
  'tyrannosaurus-rex': 'Tyrannosaurus',
  'tyrannosaurus-mcraeensis': 'Tyrannosaurus',
  'tarbosaurus-bataar': 'Tarbosaurus',
  albertosaurus: 'Albertosaurus',
  'velociraptor-mongoliensis': 'Velociraptor',
  'archaeopteryx-lithographica': 'Archaeopteryx',
  aves: 'Bird',
  'falco-peregrinus': 'Peregrine falcon',
  'raphus-cucullatus': 'Dodo',
  'ginkgo-biloba': 'Ginkgo biloba',
  'sequoiadendron-giganteum': 'Sequoiadendron giganteum',
  'amanita-muscaria': 'Amanita muscaria',
};

export function isNonRepresentativeDiagramUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return (
    lower.endsWith('.svg') ||
    lower.includes('.svg?') ||
    lower.includes('range_map') ||
    lower.includes('distribution') ||
    lower.includes('locator') ||
    lower.includes('status_iucn') ||
    lower.includes('question_book') ||
    lower.includes('commons-logo') ||
    lower.includes('red_pencil')
  );
}

/**
 * Normalizes a taxon's scientificName or ID into an accurate Wikipedia / Wikimedia Commons article title.
 */
export function cleanTaxonQueryName(rawScientificName: string, cladeId?: string): string {
  if (cladeId && WIKI_TITLE_OVERRIDES[cladeId]) {
    return WIKI_TITLE_OVERRIDES[cladeId];
  }
  const trimmed = rawScientificName.trim();
  if (trimmed.startsWith('LUCA')) {
    return 'Last universal common ancestor';
  }
  const withoutParens = trimmed.split('(')[0]?.trim() ?? '';
  return withoutParens || trimmed;
}

const RANK_MAPPING: Readonly<Record<TaxonRankId, TaxonomicRank>> = {
  root: 'root',
  domain: 'domain',
  supergroup: 'clade',
  kingdom: 'kingdom',
  superphylum: 'phylum',
  phylum: 'phylum',
  subphylum: 'subphylum',
  superdivision: 'phylum',
  superclass: 'superclass',
  class: 'class',
  subclass: 'class',
  infraclass: 'class',
  magnorder: 'class',
  clade: 'clade',
  superorder: 'superorder',
  order: 'order',
  suborder: 'suborder',
  infraorder: 'infraorder',
  parvorder: 'infraorder',
  superfamily: 'superfamily',
  family: 'family',
  subfamily: 'subfamily',
  tribe: 'tribe',
  genus: 'genus',
  species: 'species',
  subspecies: 'species',
};

export function mapTaxonRankToLegacyRank(rank: TaxonRankId): TaxonomicRank {
  return RANK_MAPPING[rank] ?? 'clade';
}

function isTaxonNodeShape(node: CladeNode | TaxonNode): node is TaxonNode {
  return 'isExtinct' in node;
}

function toOfflineFallbackInput(
  node: CladeNode | TaxonNode,
): Pick<CladeNode, 'id' | 'scientificName' | 'commonName' | 'rank' | 'parentId' | 'stratigraphy'> {
  if (!isTaxonNodeShape(node)) {
    return node;
  }
  return {
    id: node.id,
    scientificName: node.scientificName,
    commonName: node.commonName ?? '',
    rank: mapTaxonRankToLegacyRank(node.rank),
    parentId: node.parentId,
    stratigraphy: node.stratigraphy ?? DEFAULT_STRATIGRAPHY,
  };
}

function setBoundedThumbnailMemory(id: string, thumb: TaxonMediaThumbnail): void {
  if (thumbnailMemoryCache.has(id)) {
    thumbnailMemoryCache.delete(id);
  } else if (thumbnailMemoryCache.size >= MAX_MEMORY_THUMBS) {
    const oldestKey = thumbnailMemoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      thumbnailMemoryCache.delete(oldestKey);
    }
  }
  thumbnailMemoryCache.set(id, thumb);
}

interface StoredThumbnailEnvelope {
  exp: number;
  items: Record<string, TaxonMediaThumbnail>;
}

function loadPersistedThumbnails(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(LEGACY_STORAGE_KEY_THUMBNAILS_V1);
    localStorage.removeItem(LEGACY_STORAGE_KEY_THUMBNAILS_V2);
    const raw = localStorage.getItem(STORAGE_KEY_THUMBNAILS);
    if (!raw) return;
    const parsed = JSON.parse(raw) as StoredThumbnailEnvelope | Record<string, TaxonMediaThumbnail>;
    const items =
      'exp' in parsed && typeof parsed.exp === 'number'
        ? Date.now() < parsed.exp
          ? parsed.items
          : {}
        : (parsed as Record<string, TaxonMediaThumbnail>);
    for (const [cladeId, thumb] of Object.entries(items)) {
      if (thumb && typeof thumb.imageUrl === 'string') {
        const normalizedUrl = normalizeWikimediaThumbStepUrl(thumb.imageUrl);
        if (isAllowedRemoteOrDataUrl(normalizedUrl)) {
          setBoundedThumbnailMemory(cladeId, {
            ...thumb,
            imageUrl: normalizedUrl,
          });
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
}

function persistThumbnailsToStorage(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const items: Record<string, TaxonMediaThumbnail> = {};
    let count = 0;
    for (const [cladeId, thumb] of thumbnailMemoryCache.entries()) {
      if (thumb.source !== 'CuratedSilhouette' && !isPlaceholderImageUrl(thumb.imageUrl)) {
        items[cladeId] = thumb;
        count += 1;
        if (count >= MAX_LOCAL_STORAGE_THUMBS) break;
      }
    }
    const envelope: StoredThumbnailEnvelope = {
      exp: Date.now() + THUMB_TTL_MS,
      items,
    };
    localStorage.setItem(STORAGE_KEY_THUMBNAILS, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota errors
  }
}

loadPersistedThumbnails();

const thumbnailCacheResetListeners = new Set<() => void>();

/**
 * Registers a callback invoked whenever `clearThumbnailCache()` runs so sibling
 * media caches (such as `taxonGalleryService`) clear together without circular imports.
 */
export function registerThumbnailCacheResetListener(listener: () => void): () => void {
  thumbnailCacheResetListeners.add(listener);
  return () => {
    thumbnailCacheResetListeners.delete(listener);
  };
}

export function clearThumbnailCache(): void {
  thumbnailMemoryCache.clear();
  pendingThumbnailPromises.clear();
  for (const listener of thumbnailCacheResetListeners) {
    try {
      listener();
    } catch {
      // Non-fatal listener error during cache clear
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_STORAGE_KEY_THUMBNAILS_V1);
      localStorage.removeItem(LEGACY_STORAGE_KEY_THUMBNAILS_V2);
      localStorage.removeItem(STORAGE_KEY_THUMBNAILS);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns true if a finalized thumbnail is already cached in memory for `cladeId`.
 */
export function hasResolvedTaxonThumbnail(cladeId: string): boolean {
  return thumbnailMemoryCache.has(cladeId);
}

/**
 * Returns true for safe same-origin bundled taxon asset paths (`/images/taxa/<name>.webp|png|jpg|jpeg|svg`).
 */
export function isBundledLocalTaxonImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.includes('..')) return false;
  return /^\/images\/taxa\/[a-z0-9._-]+\.(?:webp|png|jpg|jpeg|svg)$/i.test(trimmed);
}

/**
 * Returns true when a URL is served from an allowlisted Wikimedia media host
 * (`upload.wikimedia.org` or `thumb.wikimedia.org`).
 */
function isWikimediaMediaHostUrl(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://upload.wikimedia.org/') ||
    trimmed.startsWith('https://thumb.wikimedia.org/')
  );
}

/**
 * Canonicalizes Wikimedia thumbnail URLs via `normalizeWikimediaImageUrl`
 * (`thumb.wikimedia.org` -> `upload.wikimedia.org`, `/800px-` -> `/500px-`, strip query).
 */
export function normalizeWikimediaThumbStepUrl(url: string): string {
  return normalizeWikimediaImageUrl(url);
}

function inferMediaSourceFromUrl(imageUrl: string): TaxonMediaSource {
  if (isBundledLocalTaxonImageUrl(imageUrl)) {
    return 'WikimediaCommons';
  }
  try {
    const parsed = new URL(imageUrl);
    if (parsed.hostname.includes('inaturalist')) return 'iNaturalist';
    if (parsed.hostname.includes('phylopic')) return 'PhyloPic';
    return 'WikimediaCommons';
  } catch {
    return 'WikimediaCommons';
  }
}

function toLegacyThumbSource(source: TaxonMediaSource): TaxonMediaThumbnail['source'] {
  if (source === 'PhyloPic') return 'PhyloPic';
  if (source === 'CuratedSilhouette') return 'CuratedSilhouette';
  return 'WikimediaCommons';
}

function isAllowedRemoteOrDataUrl(imageUrl: string): boolean {
  if (isPlaceholderImageUrl(imageUrl)) return false;
  if (imageUrl.startsWith('data:image/svg+xml')) return true;
  if (isBundledLocalTaxonImageUrl(imageUrl)) return true;
  try {
    assertAllowedScientificMediaUrl(imageUrl);
    return true;
  } catch {
    return false;
  }
}

/**
 * Synchronously returns the best immediately available thumbnail for a clade or taxon:
 * 1. Resolved live/cached Wikimedia Commons or PhyloPic thumbnail in memory/localStorage
 * 2. Node's explicit pre-seeded media/imageUrl/thumbnail (rejecting placeholder URLs)
 * 3. Instant offline CC0 SVG taxonomic archetype silhouette (`data:image/svg+xml`)
 */
export function getImmediateTaxonThumbnail(
  node: CladeNode | TaxonNode,
  ancestorIds: readonly string[] = [],
): TaxonMediaThumbnail {
  const cached = thumbnailMemoryCache.get(node.id);
  if (cached && !isPlaceholderImageUrl(cached.imageUrl)) {
    return cached;
  }

  if (isTaxonNodeShape(node)) {
    if (
      node.media &&
      !isPlaceholderImageUrl(node.media.imageUrl) &&
      isAllowedRemoteOrDataUrl(node.media.imageUrl)
    ) {
      const normalizedUrl = normalizeWikimediaThumbStepUrl(node.media.imageUrl);
      const thumb: TaxonMediaThumbnail = {
        imageUrl: normalizedUrl,
        source: toLegacyThumbSource(node.media.source),
        license: node.media.license,
        attribution: node.media.attribution,
        pageUrl: node.media.sourcePageUrl,
        isSilhouette: node.media.isSilhouette ?? false,
      };
      setBoundedThumbnailMemory(node.id, thumb);
      return thumb;
    }
    if (
      node.imageUrl &&
      !isPlaceholderImageUrl(node.imageUrl) &&
      isAllowedRemoteOrDataUrl(node.imageUrl)
    ) {
      const normalizedUrl = normalizeWikimediaThumbStepUrl(node.imageUrl);
      const source = inferMediaSourceFromUrl(normalizedUrl);
      const thumb: TaxonMediaThumbnail = {
        imageUrl: normalizedUrl,
        source: toLegacyThumbSource(source),
        license:
          source === 'iNaturalist'
            ? 'Creative Commons (iNaturalist)'
            : 'CC BY-SA / Public Domain (Wikimedia Commons)',
        attribution: `${source} (${node.scientificName})`,
        isSilhouette: false,
      };
      setBoundedThumbnailMemory(node.id, thumb);
      return thumb;
    }
  } else if (
    node.thumbnail &&
    !isPlaceholderImageUrl(node.thumbnail.imageUrl) &&
    isAllowedRemoteOrDataUrl(node.thumbnail.imageUrl)
  ) {
    const normalizedThumb: TaxonMediaThumbnail = {
      ...node.thumbnail,
      imageUrl: normalizeWikimediaThumbStepUrl(node.thumbnail.imageUrl),
    };
    setBoundedThumbnailMemory(node.id, normalizedThumb);
    return normalizedThumb;
  }

  const effectiveAncestors =
    ancestorIds.length > 0
      ? [...ancestorIds]
      : isTaxonNodeShape(node)
        ? [...node.ancestorPathIds]
        : [];
  return getOfflineFallbackThumbnail(toOfflineFallbackInput(node), effectiveAncestors);
}

/**
 * Synchronously returns a TaxonMediaAttribution for a TaxonNode without network I/O.
 */
export function getImmediateTaxonMedia(
  node: TaxonNode,
  ancestorIds: readonly string[] = [],
): TaxonMediaAttribution {
  if (
    node.media &&
    !isPlaceholderImageUrl(node.media.imageUrl) &&
    isAllowedRemoteOrDataUrl(node.media.imageUrl)
  ) {
    const normalizedUrl = normalizeWikimediaThumbStepUrl(node.media.imageUrl);
    return normalizedUrl === node.media.imageUrl
      ? node.media
      : { ...node.media, imageUrl: normalizedUrl };
  }

  const thumb = getImmediateTaxonThumbnail(node, ancestorIds);
  const source: TaxonMediaSource =
    thumb.source === 'CuratedSilhouette'
      ? 'CuratedSilhouette'
      : thumb.source === 'PhyloPic'
        ? 'PhyloPic'
        : inferMediaSourceFromUrl(thumb.imageUrl);

  return {
    imageUrl: thumb.imageUrl,
    source,
    license: thumb.license,
    attribution: thumb.attribution,
    sourcePageUrl: thumb.pageUrl,
    isSilhouette: thumb.isSilhouette,
  };
}

/**
 * Batch-fetches open-licensed Wikipedia/Wikimedia Commons page thumbnails for up to 50 clades
 * per HTTP request via the MediaWiki Action API (`prop=pageimages`), with automatic
 * redirect resolution, `origin=*` CORS parameter, diagram filtering, and host verification.
 */
export async function fetchWikimediaBatchThumbnails(
  nodes: (CladeNode | TaxonNode)[],
  thumbSize = 500,
  signal?: AbortSignal,
): Promise<Map<string, TaxonMediaThumbnail>> {
  const results = new Map<string, TaxonMediaThumbnail>();
  const uncachedNodes = nodes.filter((n) => !thumbnailMemoryCache.has(n.id));
  if (uncachedNodes.length === 0) {
    for (const n of nodes) {
      const existing = thumbnailMemoryCache.get(n.id);
      if (existing) results.set(n.id, existing);
    }
    return results;
  }

  for (let offset = 0; offset < uncachedNodes.length; offset += 50) {
    const batchSlice = uncachedNodes.slice(offset, offset + 50);
    const titleToNodes = new Map<string, (CladeNode | TaxonNode)[]>();
    for (const node of batchSlice) {
      const title = cleanTaxonQueryName(node.scientificName, node.id);
      const list = titleToNodes.get(title) ?? [];
      list.push(node);
      titleToNodes.set(title, list);
    }

    const titlesParam = Array.from(titleToNodes.keys()).join('|');
    if (!titlesParam) continue;

    const params = new URLSearchParams({
      action: 'query',
      prop: 'pageimages',
      piprop: 'thumbnail',
      pithumbsize: String(thumbSize),
      pilicense: 'free',
      redirects: '1',
      titles: titlesParam,
      format: 'json',
      formatversion: '2',
      origin: '*',
    });
    const url = `https://en.wikipedia.org/w/api.php?${params.toString()}`;

    interface MwPageItem {
      title?: string;
      thumbnail?: {
        source?: string;
        width?: number;
        height?: number;
      };
    }

    interface MwBatchResponse {
      query?: {
        normalized?: { from: string; to: string }[];
        redirects?: { from: string; to: string }[];
        pages?: MwPageItem[] | Record<string, MwPageItem>;
      };
    }

    try {
      const { data } = await auditedScientificFetch<MwBatchResponse>(
        'WikimediaCommons',
        url,
        'CC BY-SA / CC BY / Public Domain (Wikimedia Commons Free Media)',
        signal ? { signal } : undefined,
      );

      const normMap = new Map<string, string>();
      for (const n of data.query?.normalized ?? []) {
        normMap.set(n.from, n.to);
      }
      const redirMap = new Map<string, string>();
      for (const r of data.query?.redirects ?? []) {
        redirMap.set(r.from, r.to);
      }

      const resolveFinalTitle = (rawTitle: string): string => {
        const step1 = normMap.get(rawTitle) ?? rawTitle;
        return redirMap.get(step1) ?? step1;
      };

      const rawPages = data.query?.pages ?? [];
      const pageList: MwPageItem[] = Array.isArray(rawPages) ? rawPages : Object.values(rawPages);

      const pageByTitle = new Map<string, { source: string; title: string }>();
      for (const page of pageList) {
        const rawSrc = page.thumbnail?.source;
        const src = rawSrc ? normalizeWikimediaThumbStepUrl(rawSrc) : undefined;
        if (
          page.title &&
          src &&
          isWikimediaMediaHostUrl(src) &&
          !isPlaceholderImageUrl(src) &&
          !isNonRepresentativeDiagramUrl(src)
        ) {
          pageByTitle.set(page.title.toLowerCase(), { source: src, title: page.title });
        }
      }

      for (const [queryTitle, targetNodes] of titleToNodes.entries()) {
        const finalTitle = resolveFinalTitle(queryTitle).toLowerCase();
        const matchedPage =
          pageByTitle.get(finalTitle) ?? pageByTitle.get(queryTitle.toLowerCase());
        if (matchedPage) {
          for (const node of targetNodes) {
            const thumb: TaxonMediaThumbnail = {
              imageUrl: matchedPage.source,
              source: 'WikimediaCommons',
              license: 'CC BY-SA / Public Domain (Wikimedia)',
              attribution: `Wikimedia Commons (${matchedPage.title})`,
              pageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(matchedPage.title.replace(/ /g, '_'))}`,
              isSilhouette: false,
            };
            setBoundedThumbnailMemory(node.id, thumb);
            results.set(node.id, thumb);
          }
        }
      }
    } catch {
      // Gracefully fall back to per-node or offline SVG silhouettes
    }
  }

  if (results.size > 0) {
    persistThumbnailsToStorage();
  }

  return results;
}

/**
 * Resolves a single taxon's thumbnail with cascading fallback:
 * 1. Memory / LocalStorage cache or explicit pre-seeded media
 * 2. Wikipedia REST Summary API (`https://en.wikipedia.org/api/rest_v1/page/summary/{title}`)
 * 3. PhyloPic v2 API (`https://api.phylopic.org`)
 * 4. Curated CC0 SVG Silhouette (`getOfflineFallbackThumbnail`)
 */
export async function resolveTaxonThumbnail(
  node: CladeNode | TaxonNode,
  ancestorIds: readonly string[] = [],
  signal?: AbortSignal,
): Promise<TaxonMediaThumbnail> {
  const cached = thumbnailMemoryCache.get(node.id);
  if (cached && !isPlaceholderImageUrl(cached.imageUrl)) return cached;

  if (isTaxonNodeShape(node)) {
    const immediate = getImmediateTaxonThumbnail(node, ancestorIds);
    if (!immediate.isSilhouette) {
      return immediate;
    }
  }

  const inflight = pendingThumbnailPromises.get(node.id);
  if (inflight) return inflight;

  const task = (async (): Promise<TaxonMediaThumbnail> => {
    const cleanTitle = cleanTaxonQueryName(node.scientificName, node.id);

    // 1. Try Wikipedia MediaWiki Action API (returns HTTP 200 on missing titles, pilicense=free)
    try {
      const wikiParams = new URLSearchParams({
        action: 'query',
        prop: 'pageimages',
        piprop: 'thumbnail|original',
        pithumbsize: '500',
        pilicense: 'free',
        redirects: '1',
        titles: cleanTitle,
        format: 'json',
        formatversion: '2',
        origin: '*',
      });
      const wikiUrl = `https://en.wikipedia.org/w/api.php?${wikiParams.toString()}`;
      interface MwSinglePageItem {
        title?: string;
        missing?: boolean;
        thumbnail?: { source?: string };
        original?: { source?: string };
      }
      interface MwSinglePageResponse {
        query?: {
          pages?: MwSinglePageItem[];
        };
      }
      const { data } = await auditedScientificFetch<MwSinglePageResponse>(
        'Wikipedia',
        wikiUrl,
        'CC BY-SA / CC BY / Public Domain (Wikimedia Commons Free Media)',
        signal ? { signal } : undefined,
      );
      const page = data.query?.pages?.[0];
      const thumbSrc = page && !page.missing ? page.thumbnail?.source : undefined;
      const origSrc = page && !page.missing ? page.original?.source : undefined;
      const candidate =
        [thumbSrc, origSrc]
          .filter((src): src is string => typeof src === 'string')
          .map((src) => normalizeWikimediaThumbStepUrl(src))
          .find(
            (src) =>
              isWikimediaMediaHostUrl(src) &&
              !isPlaceholderImageUrl(src) &&
              !isNonRepresentativeDiagramUrl(src),
          ) ?? null;

      if (candidate) {
        const matchedTitle = page?.title ?? node.scientificName;
        const thumb: TaxonMediaThumbnail = {
          imageUrl: candidate,
          source: 'WikimediaCommons',
          license: 'CC BY-SA / Public Domain (Wikimedia)',
          attribution: `Wikimedia Commons (${matchedTitle})`,
          pageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(matchedTitle.replace(/ /g, '_'))}`,
          isSilhouette: false,
        };
        setBoundedThumbnailMemory(node.id, thumb);
        persistThumbnailsToStorage();
        return thumb;
      }
    } catch {
      // Proceed to iNaturalist fallback
    }

    // 2. Try iNaturalist open-license taxa photo fallback (CC-licensed only; null license excluded)
    try {
      const inatUrl = `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanTitle)}&per_page=3`;
      interface InatThumbResponse {
        results?: Array<{
          name?: string;
          default_photo?: {
            license_code?: string | null;
            attribution?: string | null;
            medium_url?: string | null;
            native_page_url?: string | null;
          } | null;
        }>;
      }
      const { data } = await auditedScientificFetch<InatThumbResponse>(
        'iNaturalist',
        inatUrl,
        'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
        signal ? { signal } : undefined,
      );
      for (const item of data.results ?? []) {
        const photo = item.default_photo;
        const licenseCode =
          typeof photo?.license_code === 'string' ? photo.license_code.trim() : '';
        const mediumUrl =
          typeof photo?.medium_url === 'string' ? photo.medium_url.trim() : '';
        if (!licenseCode || !mediumUrl || !isAllowedRemoteOrDataUrl(mediumUrl)) {
          continue;
        }
        if (isNonRepresentativeDiagramUrl(mediumUrl)) continue;
        const thumb: TaxonMediaThumbnail = {
          imageUrl: mediumUrl,
          source: 'WikimediaCommons',
          license: licenseCode.toUpperCase(),
          attribution:
            (typeof photo?.attribution === 'string' && photo.attribution.trim()) ||
            `iNaturalist (${licenseCode.toUpperCase()})`,
          pageUrl:
            typeof photo?.native_page_url === 'string' &&
            photo.native_page_url.startsWith('https://')
              ? photo.native_page_url
              : undefined,
          isSilhouette: false,
        };
        setBoundedThumbnailMemory(node.id, thumb);
        persistThumbnailsToStorage();
        return thumb;
      }
    } catch {
      // Proceed to PhyloPic fallback
    }

    // 3. Try PhyloPic v2 Open Silhouette API
    const phylo = await fetchPhylopicSilhouette(node.scientificName, signal);
    if (phylo && !isPlaceholderImageUrl(phylo.imageUrl)) {
      const thumb: TaxonMediaThumbnail = {
        imageUrl: phylo.imageUrl,
        source: 'PhyloPic',
        license: phylo.license || 'CC0 / CC-BY (PhyloPic v2)',
        attribution: phylo.attribution,
        isSilhouette: true,
      };
      setBoundedThumbnailMemory(node.id, thumb);
      persistThumbnailsToStorage();
      return thumb;
    }

    // 3. Offline Curated CC0 SVG Silhouette Fallback
    const effectiveAncestors =
      ancestorIds.length > 0
        ? [...ancestorIds]
        : isTaxonNodeShape(node)
          ? [...node.ancestorPathIds]
          : [];
    const fallback = getOfflineFallbackThumbnail(toOfflineFallbackInput(node), effectiveAncestors);
    setBoundedThumbnailMemory(node.id, fallback);
    return fallback;
  })();

  pendingThumbnailPromises.set(node.id, task);
  try {
    return await task;
  } finally {
    pendingThumbnailPromises.delete(node.id);
  }
}

/**
 * Resolves a TaxonMediaAttribution for SpeciesImage without importing onlineTaxonomyService.ts.
 * Order: taxon.media -> taxon.imageUrl -> Wikipedia REST Summary / PhyloPic v2 -> CC0 SVG silhouette.
 */
export async function fetchTaxonMedia(
  taxon: TaxonNode,
  signal?: AbortSignal,
): Promise<TaxonMediaAttribution> {
  if (
    taxon.media &&
    !isPlaceholderImageUrl(taxon.media.imageUrl) &&
    isAllowedRemoteOrDataUrl(taxon.media.imageUrl) &&
    !taxon.media.isSilhouette
  ) {
    const normalizedUrl = normalizeWikimediaThumbStepUrl(taxon.media.imageUrl);
    return normalizedUrl === taxon.media.imageUrl
      ? taxon.media
      : { ...taxon.media, imageUrl: normalizedUrl };
  }

  if (
    taxon.imageUrl &&
    !isPlaceholderImageUrl(taxon.imageUrl) &&
    isAllowedRemoteOrDataUrl(taxon.imageUrl) &&
    !isNonRepresentativeDiagramUrl(taxon.imageUrl)
  ) {
    const normalizedUrl = normalizeWikimediaThumbStepUrl(taxon.imageUrl);
    const source = taxon.media?.source ?? inferMediaSourceFromUrl(normalizedUrl);
    return {
      imageUrl: normalizedUrl,
      source,
      license:
        taxon.media?.license ||
        (source === 'iNaturalist'
          ? 'Creative Commons (iNaturalist)'
          : 'CC BY-SA / Public Domain (Wikimedia Commons)'),
      attribution: taxon.media?.attribution || `${source} (${taxon.scientificName})`,
      sourcePageUrl: taxon.media?.sourcePageUrl,
      isSilhouette: false,
    };
  }

  const thumb = await resolveTaxonThumbnail(taxon, taxon.ancestorPathIds, signal);
  const source: TaxonMediaSource =
    thumb.source === 'CuratedSilhouette'
      ? 'CuratedSilhouette'
      : thumb.source === 'PhyloPic'
        ? 'PhyloPic'
        : inferMediaSourceFromUrl(thumb.imageUrl);

  return {
    imageUrl: thumb.imageUrl,
    source,
    license: thumb.license,
    attribution: thumb.attribution,
    sourcePageUrl: thumb.pageUrl,
    isSilhouette: thumb.isSilhouette,
  };
}
