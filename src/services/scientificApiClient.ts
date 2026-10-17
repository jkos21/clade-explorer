import { CANONICAL_CLADES } from '../data/canonicalSplits.ts';
import { getOfflineFallbackThumbnail } from '../data/taxonSilhouettes.ts';
import type {
  CladeNode,
  PaleoLocality,
  ProvenanceRecord,
  TaxonMediaThumbnail,
  TaxonomicRank,
} from '../types/lineage.ts';

/**
 * Audited, Privacy-Hardened Scientific API Gateway
 * - Strict hostname allowlist (PBDB, OpenTreeOfLife, GPlates, PhyloPic, Macrostrat, GBIF, Wikimedia)
 * - Vernacular & Common-Name Synonym Resolver ("Denisovans", "T-rex", "Hobbit", "Woolly Mammoth", "Megalodon", etc.)
 * - Multi-source live taxon grafting (PBDB + GBIF Backbone fallback) with localStorage persistence across reloads
 * - Live GPlates GeoJSON -> 2D Equirectangular SVG path converter
 * - Live PhyloPic v2 & Wikimedia Commons open-license organism thumbnail resolver
 */

export const ALLOWED_SCIENTIFIC_HOSTS = new Set<string>([
  'paleobiodb.org',
  'api.opentreeoflife.org',
  'gws.gplates.org',
  'api.phylopic.org',
  'images.phylopic.org',
  'macrostrat.org',
  'api.gbif.org',
  'en.wikipedia.org',
  'upload.wikimedia.org',
]);

export const VERNACULAR_SYNONYM_MAP: Record<string, string> = {
  't-rex': 'Tyrannosaurus rex',
  trex: 'Tyrannosaurus rex',
  't. rex': 'Tyrannosaurus rex',
  denisovan: 'Homo denisova',
  denisovans: 'Homo denisova',
  'dragon man': 'Homo denisova',
  neanderthal: 'Homo neanderthalensis',
  neanderthals: 'Homo neanderthalensis',
  hobbit: 'Homo floresiensis',
  lucy: 'Australopithecus afarensis',
  human: 'Homo sapiens',
  humans: 'Homo sapiens',
  chimp: 'Pan',
  chimpanzee: 'Pan',
  gorilla: 'Gorilla',
  mammoth: 'Mammuthus primigenius',
  'woolly mammoth': 'Mammuthus primigenius',
  megalodon: 'Otodus megalodon',
  trilobite: 'Paradoxides',
  trilobites: 'Paradoxides',
  raptor: 'Velociraptor mongoliensis',
  sabertooth: 'Smilodon fatalis',
  'saber-toothed cat': 'Smilodon fatalis',
  alligator: 'Alligator mississippiensis',
  falcon: 'Falco peregrinus',
  coelacanth: 'Latimeria chalumnae',
  tuatara: 'Sphenodon punctatus',
};

const STORAGE_KEY_GRAFTED = 'clade_explorer_grafted_nodes_v1';
const provenanceLedger: ProvenanceRecord[] = [];
const memoryResponseCache = new Map<string, unknown>();
const silhouetteCache = new Map<string, { imageUrl: string; attribution: string } | null>();

export function getProvenanceLedger(): readonly ProvenanceRecord[] {
  return provenanceLedger;
}

export function clearScientificCache(): void {
  memoryResponseCache.clear();
  silhouetteCache.clear();
  thumbnailMemoryCache.clear();
  try {
    localStorage.removeItem(STORAGE_KEY_GRAFTED);
    localStorage.removeItem(STORAGE_KEY_THUMBNAILS);
  } catch {
    // Ignore storage errors in non-browser contexts
  }
}

/**
 * Restores previously live-grafted nodes from localStorage on startup
 * so user discoveries persist across browser reloads.
 */
export function restorePersistedGraftedNodes(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_GRAFTED);
    if (!raw) return 0;
    const savedNodes = JSON.parse(raw) as CladeNode[];
    let count = 0;
    for (const node of savedNodes) {
      if (!CANONICAL_CLADES[node.id]) {
        CANONICAL_CLADES[node.id] = node;
        const parent = node.parentId ? CANONICAL_CLADES[node.parentId] : undefined;
        if (parent && !parent.childIds.includes(node.id)) {
          parent.childIds.push(node.id);
          for (const chId of parent.childIds) {
            if (CANONICAL_CLADES[chId]) {
              CANONICAL_CLADES[chId].sisterCladeIds = parent.childIds.filter((id) => id !== chId);
            }
          }
        }
        count += 1;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

function persistGraftedNode(node: CladeNode): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_GRAFTED);
    const list: CladeNode[] = raw ? (JSON.parse(raw) as CladeNode[]) : [];
    const filtered = list.filter((n) => n.id !== node.id);
    filtered.push(node);
    localStorage.setItem(STORAGE_KEY_GRAFTED, JSON.stringify(filtered.slice(-60)));
  } catch {
    // Ignore storage quota errors
  }
}

function assertAllowedUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' || !ALLOWED_SCIENTIFIC_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `[Security Guardrail] Blocked request to non-allowlisted host "${parsed.hostname}". Allowed hosts: ${Array.from(ALLOWED_SCIENTIFIC_HOSTS).join(', ')}`,
    );
  }
  return parsed;
}

export async function auditedScientificFetch<T>(
  sourceApi: ProvenanceRecord['sourceApi'],
  rawUrl: string,
  license: string,
  init?: RequestInit,
): Promise<{ data: T; provenance: ProvenanceRecord }> {
  const validatedUrl = assertAllowedUrl(rawUrl);
  const cacheKey = `${init?.method ?? 'GET'}:${validatedUrl.toString()}`;

  if (memoryResponseCache.has(cacheKey)) {
    const provenance: ProvenanceRecord = {
      id: `prov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sourceApi,
      requestUrl: validatedUrl.toString(),
      timestampIso: new Date().toISOString(),
      latencyMs: 0,
      fromCache: true,
      status: 'ok',
      license,
    };
    provenanceLedger.unshift(provenance);
    return { data: memoryResponseCache.get(cacheKey) as T, provenance };
  }

  const startMs = performance.now();
  try {
    const response = await fetch(validatedUrl.toString(), {
      ...init,
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${validatedUrl.hostname}`);
    }

    const data = (await response.json()) as T;
    const latencyMs = Math.round(performance.now() - startMs);
    memoryResponseCache.set(cacheKey, data);

    const provenance: ProvenanceRecord = {
      id: `prov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sourceApi,
      requestUrl: validatedUrl.toString(),
      timestampIso: new Date().toISOString(),
      latencyMs,
      fromCache: false,
      status: 'ok',
      license,
    };
    provenanceLedger.unshift(provenance);
    return { data, provenance };
  } catch (error) {
    const latencyMs = Math.round(performance.now() - startMs);
    const provenance: ProvenanceRecord = {
      id: `prov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sourceApi,
      requestUrl: validatedUrl.toString(),
      timestampIso: new Date().toISOString(),
      latencyMs,
      fromCache: false,
      status: 'error',
      license,
      notes: error instanceof Error ? error.message : String(error),
    };
    provenanceLedger.unshift(provenance);
    throw error;
  }
}

async function resolveScientificNameViaGbif(rawQuery: string): Promise<{
  scientificName: string;
  commonName?: string;
  rank?: string;
  family?: string;
  order?: string;
  class?: string;
} | null> {
  const lower = rawQuery.trim().toLowerCase();
  if (VERNACULAR_SYNONYM_MAP[lower]) {
    return { scientificName: VERNACULAR_SYNONYM_MAP[lower], commonName: rawQuery.trim() };
  }
  try {
    const params = new URLSearchParams({ q: rawQuery.trim(), limit: '5' });
    const url = `https://api.gbif.org/v1/species/search?${params.toString()}`;
    interface GbifItem {
      canonicalName?: string;
      vernacularNames?: { vernacularName: string }[];
      rank?: string;
      family?: string;
      order?: string;
      class?: string;
    }
    const { data } = await auditedScientificFetch<{ results?: GbifItem[] }>(
      'OpenTreeOfLife',
      url,
      'CC0 1.0 (GBIF Backbone Taxonomy)',
    );
    const hit = data.results?.find((r) => Boolean(r.canonicalName));
    if (!hit || !hit.canonicalName) return null;
    return {
      scientificName: hit.canonicalName,
      commonName: hit.vernacularNames?.[0]?.vernacularName,
      rank: hit.rank?.toLowerCase(),
      family: hit.family,
      order: hit.order,
      class: hit.class,
    };
  } catch {
    return null;
  }
}

export async function fetchAndGraftPbdbTaxon(taxonQuery: string): Promise<CladeNode | null> {
  const rawClean = taxonQuery.trim();
  if (!rawClean) return null;

  const mappedQuery = VERNACULAR_SYNONYM_MAP[rawClean.toLowerCase()] ?? rawClean;

  const existingLocal = Object.values(CANONICAL_CLADES).find(
    (c) =>
      c.scientificName.toLowerCase() === mappedQuery.toLowerCase() ||
      c.scientificName.toLowerCase().includes(mappedQuery.toLowerCase()) ||
      c.commonName.toLowerCase().includes(rawClean.toLowerCase()),
  );
  if (existingLocal) {
    return existingLocal;
  }

  interface PbdbTaxonRecord {
    taxon_no: number;
    taxon_name: string;
    taxon_rank?: string;
    common_name?: string;
    parent_no?: number;
    firstapp_max_ma?: number;
    lastapp_min_ma?: number;
    is_extant?: string;
    diet?: string;
    class?: string;
    order?: string;
    family?: string;
  }

  let searchName = mappedQuery;
  let gbifHint: Awaited<ReturnType<typeof resolveScientificNameViaGbif>> = null;

  const selfParams = new URLSearchParams({
    name: searchName,
    show: 'attr,app,class,ecotaph',
    vocab: 'pbdb',
  });
  const selfUrl = `https://paleobiodb.org/data1.2/taxa/list.json?${selfParams.toString()}`;

  let primary: PbdbTaxonRecord | undefined;
  try {
    const { data: selfData } = await auditedScientificFetch<{ records: PbdbTaxonRecord[] }>(
      'PBDB',
      selfUrl,
      'CC BY 4.0 (Paleobiology Database)',
    );
    primary = selfData.records?.[0];
  } catch {
    primary = undefined;
  }

  if (!primary) {
    gbifHint = await resolveScientificNameViaGbif(rawClean);
    if (gbifHint?.scientificName) {
      searchName = gbifHint.scientificName;
      try {
        const retryParams = new URLSearchParams({
          name: searchName,
          show: 'attr,app,class,ecotaph',
          vocab: 'pbdb',
        });
        const retryUrl = `https://paleobiodb.org/data1.2/taxa/list.json?${retryParams.toString()}`;
        const { data: retryData } = await auditedScientificFetch<{ records: PbdbTaxonRecord[] }>(
          'PBDB',
          retryUrl,
          'CC BY 4.0 (Paleobiology Database)',
        );
        primary = retryData.records?.[0];
      } catch {
        primary = undefined;
      }
    }
  }

  if (!primary && gbifHint) {
    const candidateNames = [gbifHint.family, gbifHint.order, gbifHint.class].filter(Boolean);
    let matchedParentId = 'clade_bilateria';
    for (const cand of candidateNames) {
      const match = Object.values(CANONICAL_CLADES).find((c) =>
        c.scientificName.toLowerCase().includes((cand ?? '').toLowerCase()),
      );
      if (match) {
        matchedParentId = match.id;
        break;
      }
    }
    const nodeId = `gbif_${gbifHint.scientificName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    const gbifNode: CladeNode = {
      id: nodeId,
      scientificName: gbifHint.scientificName,
      commonName: gbifHint.commonName || `${rawClean} (GBIF Resolved)`,
      rank: (gbifHint.rank as TaxonomicRank) || 'species',
      parentId: matchedParentId,
      sisterCladeIds: [],
      childIds: [],
      extinct: false,
      diagnosticTraits: [
        `Resolved via GBIF Backbone Taxonomy (${[gbifHint.class, gbifHint.order, gbifHint.family].filter(Boolean).join(' → ')})`,
      ],
      diet: 'varied',
      stratigraphy: {
        era: 'Cenozoic',
        period: 'Quaternary-Modern',
        epoch: 'Pleistocene–Holocene',
        stage: 'Modern',
        earlyAgeMa: 2.5,
        lateAgeMa: 0.0,
        icsColorHex: '#34d399',
      },
      paleogeographySummary: 'Resolved live via GBIF Backbone Taxonomy.',
    };
    CANONICAL_CLADES[nodeId] = gbifNode;
    const parentNode = CANONICAL_CLADES[matchedParentId];
    if (parentNode && !parentNode.childIds.includes(nodeId)) {
      parentNode.childIds.push(nodeId);
      for (const childId of parentNode.childIds) {
        CANONICAL_CLADES[childId].sisterCladeIds = parentNode.childIds.filter((id) => id !== childId);
      }
    }
    persistGraftedNode(gbifNode);
    return gbifNode;
  }

  if (!primary) return null;

  const validRanks = new Set<TaxonomicRank>([
    'domain', 'kingdom', 'phylum', 'subphylum', 'superclass', 'class', 'clade',
    'superorder', 'order', 'suborder', 'infraorder', 'superfamily', 'family',
    'subfamily', 'tribe', 'genus', 'species',
  ]);
  const mappedRank: TaxonomicRank =
    primary.taxon_rank && validRanks.has(primary.taxon_rank as TaxonomicRank)
      ? (primary.taxon_rank as TaxonomicRank)
      : 'genus';

  const earlyMa = Number((primary.firstapp_max_ma ?? 66.0).toFixed(1));
  const lateMa = Number((primary.lastapp_min_ma ?? 0.0).toFixed(1));
  const era =
    earlyMa > 541 ? 'Precambrian' : earlyMa > 252 ? 'Paleozoic' : earlyMa > 66 ? 'Mesozoic' : 'Cenozoic';

  const candidateNames = [primary.family, primary.order, primary.class].filter(Boolean);
  let matchedParentId = 'clade_bilateria';
  for (const cand of candidateNames) {
    const match = Object.values(CANONICAL_CLADES).find((c) =>
      c.scientificName.toLowerCase().includes((cand ?? '').toLowerCase()),
    );
    if (match) {
      matchedParentId = match.id;
      break;
    }
  }

  const nodeId = `pbdb_${primary.taxon_no}`;
  const graftedNode: CladeNode = {
    id: nodeId,
    scientificName: primary.taxon_name,
    commonName:
      primary.common_name ||
      gbifHint?.commonName ||
      `${primary.taxon_rank ?? 'Taxon'} (${primary.family ?? primary.order ?? 'PBDB Live'})`,
    rank: mappedRank,
    parentId: matchedParentId,
    sisterCladeIds: [],
    childIds: [],
    extinct: primary.is_extant !== 'extant',
    diagnosticTraits: [
      `Live-resolved from Paleobiology Database (Taxon #${primary.taxon_no})`,
      `Classification: ${[primary.class, primary.order, primary.family].filter(Boolean).join(' → ') || 'Bilateria'}`,
    ],
    diet: (primary.diet as CladeNode['diet']) || 'varied',
    stratigraphy: {
      era,
      period: earlyMa > 252 ? 'Paleozoic' : earlyMa > 145 ? 'Jurassic/Triassic' : earlyMa > 66 ? 'Cretaceous' : 'Cenozoic',
      epoch: `${earlyMa}–${lateMa} Ma`,
      stage: 'PBDB Stratigraphic Range',
      earlyAgeMa: earlyMa,
      lateAgeMa: lateMa,
      icsColorHex: '#38bdf8',
    },
    paleogeographySummary: `Dynamically fetched from Paleobiology Database (${earlyMa}–${lateMa} Ma).`,
    pbdbTaxonNo: primary.taxon_no,
  };

  CANONICAL_CLADES[nodeId] = graftedNode;
  const parentNode = CANONICAL_CLADES[matchedParentId];
  if (parentNode && !parentNode.childIds.includes(nodeId)) {
    parentNode.childIds.push(nodeId);
    for (const childId of parentNode.childIds) {
      CANONICAL_CLADES[childId].sisterCladeIds = parentNode.childIds.filter((id) => id !== childId);
    }
  }
  persistGraftedNode(graftedNode);

  try {
    const childParams = new URLSearchParams({
      name: primary.taxon_name,
      rel: 'children',
      show: 'attr,app,ecotaph',
      limit: '12',
      vocab: 'pbdb',
    });
    const childUrl = `https://paleobiodb.org/data1.2/taxa/list.json?${childParams.toString()}`;
    const { data: childData } = await auditedScientificFetch<{ records: PbdbTaxonRecord[] }>(
      'PBDB',
      childUrl,
      'CC BY 4.0 (Paleobiology Database)',
    );
    for (const ch of (childData.records ?? []).slice(0, 10)) {
      if (ch.taxon_no === primary.taxon_no) continue;
      const chId = `pbdb_${ch.taxon_no}`;
      if (!CANONICAL_CLADES[chId]) {
        const chEarly = Number((ch.firstapp_max_ma ?? earlyMa).toFixed(1));
        const chLate = Number((ch.lastapp_min_ma ?? lateMa).toFixed(1));
        const childNode: CladeNode = {
          id: chId,
          scientificName: ch.taxon_name,
          commonName: ch.common_name || `${ch.taxon_rank ?? 'Member'} of ${primary.taxon_name}`,
          rank: (ch.taxon_rank && validRanks.has(ch.taxon_rank as TaxonomicRank)
            ? ch.taxon_rank
            : 'species') as TaxonomicRank,
          parentId: nodeId,
          sisterCladeIds: [],
          childIds: [],
          extinct: ch.is_extant !== 'extant',
          diagnosticTraits: [`Child taxon of ${primary.taxon_name} (PBDB #${ch.taxon_no})`],
          diet: (ch.diet as CladeNode['diet']) || graftedNode.diet,
          stratigraphy: {
            ...graftedNode.stratigraphy,
            earlyAgeMa: chEarly,
            lateAgeMa: chLate,
          },
          paleogeographySummary: `Recorded in PBDB (${chEarly}–${chLate} Ma).`,
          pbdbTaxonNo: ch.taxon_no,
        };
        CANONICAL_CLADES[chId] = childNode;
        graftedNode.childIds.push(chId);
        persistGraftedNode(childNode);
      }
    }
    for (const chId of graftedNode.childIds) {
      CANONICAL_CLADES[chId].sisterCladeIds = graftedNode.childIds.filter((id) => id !== chId);
    }
  } catch {
    // Non-fatal if child fetch fails
  }

  return graftedNode;
}

export async function fetchPbdbPaleoLocalities(taxonName: string): Promise<PaleoLocality[]> {
  const params = new URLSearchParams({
    base_name: taxonName,
    show: 'coords,paleoloc,time,strat',
    limit: '150',
    vocab: 'pbdb',
  });
  const url = `https://paleobiodb.org/data1.2/occs/list.json?${params.toString()}`;

  interface PbdbOccRecord {
    occurrence_no: number;
    accepted_name: string;
    lat?: number;
    lng?: number;
    paleolat?: number;
    paleolng?: number;
    max_ma?: number;
    min_ma?: number;
    formation?: string;
  }

  const { data } = await auditedScientificFetch<{ records: PbdbOccRecord[] }>(
    'PBDB',
    url,
    'CC BY 4.0 (Paleobiology Database)',
  );

  return (data.records ?? [])
    .filter((r) => typeof r.paleolat === 'number' && typeof r.paleolng === 'number')
    .map((r) => ({
      occurrenceId: String(r.occurrence_no),
      taxonName: r.accepted_name,
      modernLat: r.lat ?? 0,
      modernLng: r.lng ?? 0,
      paleoLat: r.paleolat!,
      paleoLng: r.paleolng!,
      ageMa: Number((((r.max_ma ?? 66) + (r.min_ma ?? 66)) / 2).toFixed(1)),
      formation: r.formation,
    }));
}

/**
 * Fetches reconstructed continental coastlines (GeoJSON) at `ageMa` from GPlates Web Service
 * and converts them into 2D Equirectangular SVG `<path d="...">` strings for [0..720, 0..360].
 */
export async function fetchGplatesCoastlinesSvgPaths(ageMa: number): Promise<string[]> {
  const clampedAge = Math.max(0, Math.min(750, Math.round(ageMa)));
  const url = `https://gws.gplates.org/reconstruct/coastlines/?time=${clampedAge}&model=MERDITH2021`;

  interface GeoJsonFeature {
    geometry?: {
      type: string;
      coordinates: unknown;
    };
  }

  const { data } = await auditedScientificFetch<{ features?: GeoJsonFeature[] }>(
    'GPlates',
    url,
    'CC BY 4.0 (EarthByte / GPlates Web Service)',
  );

  const svgPaths: string[] = [];
  const toSvgCoord = (lng: number, lat: number): [number, number] => [
    Number((((lng + 180) / 360) * 720).toFixed(1)),
    Number((((90 - lat) / 180) * 360).toFixed(1)),
  ];

  const ringToPath = (ring: number[][]): string => {
    if (!Array.isArray(ring) || ring.length < 2) return '';
    const segments: string[] = [];
    for (let i = 0; i < ring.length; i++) {
      const pt = ring[i];
      if (!Array.isArray(pt) || pt.length < 2) continue;
      // Skip antimeridian wrap jumps > 150 degrees longitude
      if (i > 0 && Math.abs(pt[0] - ring[i - 1][0]) > 150) {
        const [x, y] = toSvgCoord(pt[0], pt[1]);
        segments.push(`M${x},${y}`);
      } else {
        const [x, y] = toSvgCoord(pt[0], pt[1]);
        segments.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
      }
    }
    return segments.join(' ');
  };

  for (const feat of (data.features ?? []).slice(0, 350)) {
    const geom = feat.geometry;
    if (!geom) continue;
    if (geom.type === 'LineString') {
      const d = ringToPath(geom.coordinates as number[][]);
      if (d) svgPaths.push(d);
    } else if (geom.type === 'MultiLineString' || geom.type === 'Polygon') {
      for (const ring of geom.coordinates as number[][][]) {
        const d = ringToPath(ring);
        if (d) svgPaths.push(d);
      }
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates as number[][][][]) {
        for (const ring of poly) {
          const d = ringToPath(ring);
          if (d) svgPaths.push(d);
        }
      }
    }
  }

  return svgPaths;
}

/**
 * Resolves a vector or raster organism silhouette from PhyloPic API v2.
 */
export async function fetchPhylopicSilhouette(
  scientificName: string,
): Promise<{ imageUrl: string; attribution: string } | null> {
  const clean = cleanTaxonQueryName(scientificName).split(' ')[0].toLowerCase();
  if (!clean) return null;
  if (silhouetteCache.has(clean)) {
    return silhouetteCache.get(clean) ?? null;
  }

  try {
    const params = new URLSearchParams({
      filter_name: clean,
      embed_primaryImage: 'true',
    });
    const url = `https://api.phylopic.org/nodes?${params.toString()}`;
    interface PhyloPicResponse {
      _embedded?: {
        primaryImage?: {
          attribution?: string;
          _links?: {
            vectorFile?: { href: string };
            rasterFiles?: { href: string }[];
          };
        };
      };
    }
    const { data } = await auditedScientificFetch<PhyloPicResponse>(
      'PhyloPic',
      url,
      'CC0 / CC-BY (PhyloPic v2)',
    );
    const img = data._embedded?.primaryImage;
    const href = img?._links?.vectorFile?.href ?? img?._links?.rasterFiles?.[0]?.href;
    if (!href) {
      silhouetteCache.set(clean, null);
      return null;
    }
    const result = {
      imageUrl: href,
      attribution: img?.attribution || 'PhyloPic Open Silhouette',
    };
    silhouetteCache.set(clean, result);
    return result;
  } catch {
    silhouetteCache.set(clean, null);
    return null;
  }
}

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

