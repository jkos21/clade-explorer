import { getOfflineFallbackThumbnail } from '../data/taxonSilhouettes.ts';
import type { CladeNode, TaxonMediaThumbnail } from '../types/lineage.ts';
import { auditedScientificFetch, fetchPhylopicSilhouette } from './scientificApiClient.ts';

// ============================================================================
// OPEN-LICENSE THUMBNAIL RESOLVER (Wikimedia Commons + PhyloPic + CC0 Seed)
// ============================================================================

const STORAGE_KEY_THUMBNAILS = 'clade_explorer_thumbnails_v1';
const THUMB_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7-day TTL for resolved thumbnails
const thumbnailMemoryCache = new Map<string, TaxonMediaThumbnail>();
const pendingThumbnailPromises = new Map<string, Promise<TaxonMediaThumbnail>>();

export const WIKI_TITLE_OVERRIDES: Record<string, string> = {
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
};

/**
 * Normalizes a clade's scientificName or ID into an accurate Wikipedia / Wikimedia Commons article title.
 */
export function cleanTaxonQueryName(rawScientificName: string, cladeId?: string): string {
  if (cladeId && WIKI_TITLE_OVERRIDES[cladeId]) {
    return WIKI_TITLE_OVERRIDES[cladeId];
  }
  const trimmed = rawScientificName.trim();
  if (trimmed.startsWith('LUCA')) {
    return 'Last universal common ancestor';
  }
  const withoutParens = trimmed.split('(')[0].trim();
  return withoutParens || trimmed;
}

interface StoredThumbnailEnvelope {
  exp: number;
  items: Record<string, TaxonMediaThumbnail>;
}

function loadPersistedThumbnails(): void {
  try {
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
        thumbnailMemoryCache.set(cladeId, thumb);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

function persistThumbnailsToStorage(): void {
  try {
    const items: Record<string, TaxonMediaThumbnail> = {};
    let count = 0;
    for (const [cladeId, thumb] of thumbnailMemoryCache.entries()) {
      if (thumb.source !== 'CuratedSilhouette') {
        items[cladeId] = thumb;
        count += 1;
        if (count >= 160) break;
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

export function clearThumbnailCache(): void {
  thumbnailMemoryCache.clear();
  try {
    localStorage.removeItem(STORAGE_KEY_THUMBNAILS);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns true if a non-fallback (or finalized) thumbnail is already cached in memory for `cladeId`.
 */
export function hasResolvedTaxonThumbnail(cladeId: string): boolean {
  return thumbnailMemoryCache.has(cladeId);
}

/**
 * Synchronously returns the best immediately available thumbnail for a clade:
 * 1. Resolved live/cached Wikimedia Commons or PhyloPic thumbnail in memory/localStorage
 * 2. Node's explicit pre-seeded thumbnail
 * 3. Instant offline CC0 SVG taxonomic archetype silhouette (`data:image/svg+xml`)
 */
export function getImmediateTaxonThumbnail(
  node: CladeNode,
  ancestorIds: string[] = [],
): TaxonMediaThumbnail {
  const cached = thumbnailMemoryCache.get(node.id);
  if (cached) return cached;
  if (node.thumbnail) {
    thumbnailMemoryCache.set(node.id, node.thumbnail);
    return node.thumbnail;
  }
  return getOfflineFallbackThumbnail(node, ancestorIds);
}

/**
 * Batch-fetches open-licensed Wikipedia/Wikimedia Commons page thumbnails for up to 50 clades
 * per HTTP request via the MediaWiki Action API (`prop=pageimages`), with automatic
 * redirect resolution and `upload.wikimedia.org` host verification.
 */
export async function fetchWikimediaBatchThumbnails(
  nodes: CladeNode[],
  thumbSize = 160,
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
    const titleToNodes = new Map<string, CladeNode[]>();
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
      pilicense: 'any',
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
        'Wikimedia',
        url,
        'CC BY-SA / Public Domain / Fair-Use Thumbnail (Wikimedia Commons)',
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
        const src = page.thumbnail?.source;
        if (page.title && src && src.startsWith('https://upload.wikimedia.org/')) {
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
            thumbnailMemoryCache.set(node.id, thumb);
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
 * 1. Memory / LocalStorage cache
 * 2. Wikimedia REST Summary API (`https://en.wikipedia.org/api/rest_v1/page/summary/{title}`)
 * 3. PhyloPic v2 API (`https://api.phylopic.org`)
 * 4. Curated CC0 SVG Silhouette (`getOfflineFallbackThumbnail`)
 */
export async function resolveTaxonThumbnail(
  node: CladeNode,
  ancestorIds: string[] = [],
): Promise<TaxonMediaThumbnail> {
  const cached = thumbnailMemoryCache.get(node.id);
  if (cached) return cached;

  const inflight = pendingThumbnailPromises.get(node.id);
  if (inflight) return inflight;

  const task = (async (): Promise<TaxonMediaThumbnail> => {
    const cleanTitle = cleanTaxonQueryName(node.scientificName, node.id);

    // 1. Try Wikimedia REST Summary endpoint
    try {
      const encoded = encodeURIComponent(cleanTitle.replace(/ /g, '_'));
      const wikiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`;
      interface WikiSummaryResponse {
        title?: string;
        thumbnail?: { source?: string };
        content_urls?: { desktop?: { page?: string } };
      }
      const { data } = await auditedScientificFetch<WikiSummaryResponse>(
        'Wikimedia',
        wikiUrl,
        'CC BY-SA / Public Domain (Wikimedia Commons)',
      );
      const src = data.thumbnail?.source;
      if (src && src.startsWith('https://upload.wikimedia.org/')) {
        const thumb: TaxonMediaThumbnail = {
          imageUrl: src,
          source: 'WikimediaCommons',
          license: 'CC BY-SA / Public Domain (Wikimedia)',
          attribution: `Wikimedia Commons (${data.title ?? node.scientificName})`,
          pageUrl: data.content_urls?.desktop?.page,
          isSilhouette: false,
        };
        thumbnailMemoryCache.set(node.id, thumb);
        persistThumbnailsToStorage();
        return thumb;
      }
    } catch {
      // Proceed to PhyloPic fallback
    }

    // 2. Try PhyloPic v2 Open Silhouette API
    const phylo = await fetchPhylopicSilhouette(node.scientificName);
    if (phylo) {
      const thumb: TaxonMediaThumbnail = {
        imageUrl: phylo.imageUrl,
        source: 'PhyloPic',
        license: 'CC0 / CC-BY (PhyloPic v2)',
        attribution: phylo.attribution,
        isSilhouette: true,
      };
      thumbnailMemoryCache.set(node.id, thumb);
      persistThumbnailsToStorage();
      return thumb;
    }

    // 3. Offline Curated CC0 SVG Silhouette Fallback
    const fallback = getOfflineFallbackThumbnail(node, ancestorIds);
    thumbnailMemoryCache.set(node.id, fallback);
    return fallback;
  })();

  pendingThumbnailPromises.set(node.id, task);
  try {
    return await task;
  } finally {
    pendingThumbnailPromises.delete(node.id);
  }
}
