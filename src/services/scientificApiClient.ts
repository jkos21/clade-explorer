import { CANONICAL_CLADES } from '../data/canonicalSplits.ts';
import type { TaxonNode } from '../domain/contracts.ts';
import {
  buildProjectedLandPaths,
  makeCoordLookupKey,
  normalizeLng,
  projectGeoToSvg,
} from '../domain/paleoProjection.ts';
import {
  sanitizeVernacularCommonName,
  taxonomyDatabase,
} from '../domain/taxonomyDatabase.ts';
import type {
  CladeNode,
  PaleoLocality,
  TaxonomicRank,
} from '../types/lineage.ts';
import type {
  AuditedFetchResult,
  OnlineMrcaVerificationResult,
  ScientificAllowedHost,
  ScientificApiClientContract,
  ScientificApiHost,
  ScientificHostAllowlistContract,
  ScientificMediaHost,
  ScientificProvenanceEntry,
  ScientificSourceApi,
} from './contracts.ts';

/**
 * Audited, Privacy-Hardened 14-Host Scientific API Gateway
 * - Strict 14-host HTTPS allowlist (9 JSON API hosts + 5 Media CDN hosts)
 * - Strips any custom User-Agent headers to prevent browser CORS preflight failures
 * - Bounded in-memory response cache & 250-entry provenance ring buffer
 * - Vernacular synonym resolver, PBDB paleolocalities, GPlates coastlines, PhyloPic v2, OTOL v3 MRCA
 */

export const ALLOWED_SCIENTIFIC_API_HOSTS: ReadonlySet<ScientificApiHost> = new Set<ScientificApiHost>([
  'api.inaturalist.org',
  'api.gbif.org',
  'en.wikipedia.org',
  'commons.wikimedia.org',
  'paleobiodb.org',
  'api.opentreeoflife.org',
  'gws.gplates.org',
  'api.phylopic.org',
  'macrostrat.org',
]);

export const ALLOWED_SCIENTIFIC_MEDIA_HOSTS: ReadonlySet<ScientificMediaHost> = new Set<ScientificMediaHost>([
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'images.phylopic.org',
  'inaturalist-open-data.s3.amazonaws.com',
  'static.inaturalist.org',
]);

export const ALLOWED_SCIENTIFIC_HOSTS: ReadonlySet<ScientificAllowedHost> = new Set<ScientificAllowedHost>([
  ...ALLOWED_SCIENTIFIC_API_HOSTS,
  ...ALLOWED_SCIENTIFIC_MEDIA_HOSTS,
]);

export const SCIENTIFIC_HOST_ALLOWLIST: ScientificHostAllowlistContract = {
  apiHosts: ALLOWED_SCIENTIFIC_API_HOSTS,
  mediaHosts: ALLOWED_SCIENTIFIC_MEDIA_HOSTS,
  allAllowedHosts: ALLOWED_SCIENTIFIC_HOSTS,
};

export type ProvenanceRecord = ScientificProvenanceEntry;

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
const MAX_PROVENANCE_ENTRIES = 250;
const MAX_MEMORY_CACHE_ENTRIES = 500;

const provenanceLedger: ScientificProvenanceEntry[] = [];
const memoryResponseCache = new Map<string, unknown>();
const silhouetteCache = new Map<string, { imageUrl: string; attribution: string; license: string } | null>();
let cachedPhylopicBuild: number | null = null;

function recordProvenance(entry: ScientificProvenanceEntry): void {
  provenanceLedger.unshift(entry);
  if (provenanceLedger.length > MAX_PROVENANCE_ENTRIES) {
    provenanceLedger.length = MAX_PROVENANCE_ENTRIES;
  }
}

function setBoundedResponseCache(key: string, value: unknown): void {
  if (memoryResponseCache.has(key)) {
    memoryResponseCache.delete(key);
  } else if (memoryResponseCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
    const oldestKey = memoryResponseCache.keys().next().value;
    if (oldestKey !== undefined) {
      memoryResponseCache.delete(oldestKey);
    }
  }
  memoryResponseCache.set(key, value);
}

function inlineCleanTaxonName(rawScientificName: string): string {
  const trimmed = rawScientificName.trim();
  if (trimmed.startsWith('LUCA')) {
    return 'Last universal common ancestor';
  }
  const withoutParens = trimmed.split('(')[0]?.trim() ?? '';
  return withoutParens || trimmed;
}

export function getProvenanceLedger(): readonly ScientificProvenanceEntry[] {
  return provenanceLedger;
}

export function clearScientificCache(): void {
  memoryResponseCache.clear();
  silhouetteCache.clear();
  cachedPhylopicBuild = null;
  provenanceLedger.length = 0;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY_GRAFTED);
    }
  } catch {
    // Ignore storage errors in non-browser contexts
  }
}

export function assertAllowedScientificUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`[Security Guardrail] Invalid scientific URL: "${rawUrl}"`);
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.port !== '' ||
    !ALLOWED_SCIENTIFIC_HOSTS.has(parsed.hostname as ScientificAllowedHost)
  ) {
    throw new Error(
      `[Security Guardrail] Blocked request to non-allowlisted URL "${parsed.protocol}//${parsed.hostname}". Allowed hosts: ${Array.from(ALLOWED_SCIENTIFIC_HOSTS).join(', ')}`,
    );
  }
  return parsed;
}

export function assertAllowedScientificMediaUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`[Security Guardrail] Invalid media URL: "${rawUrl}"`);
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.port !== '' ||
    !ALLOWED_SCIENTIFIC_MEDIA_HOSTS.has(parsed.hostname as ScientificMediaHost)
  ) {
    throw new Error(
      `[Security Guardrail] Blocked media URL on non-allowlisted CDN host "${parsed.protocol}//${parsed.hostname}". Allowed media hosts: ${Array.from(ALLOWED_SCIENTIFIC_MEDIA_HOSTS).join(', ')}`,
    );
  }
  return parsed;
}

function sanitizeRequestHeaders(rawHeaders: RequestInit['headers']): Headers | undefined {
  if (!rawHeaders) return undefined;
  const sanitized = new Headers(rawHeaders);
  sanitized.delete('user-agent');
  sanitized.delete('User-Agent');
  for (const _entry of sanitized.entries()) {
    return sanitized;
  }
  return undefined;
}

function buildMergedAbortSignal(
  externalSignal: AbortSignal | null | undefined,
  timeoutMs: number,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([externalSignal, timeoutSignal]);
  }
  const controller = new AbortController();
  const abortFrom = (src: AbortSignal) => {
    if (!controller.signal.aborted) {
      controller.abort(src.reason);
    }
  };
  if (externalSignal.aborted) {
    abortFrom(externalSignal);
  } else {
    externalSignal.addEventListener('abort', () => abortFrom(externalSignal), { once: true });
  }
  if (timeoutSignal.aborted) {
    abortFrom(timeoutSignal);
  } else {
    timeoutSignal.addEventListener('abort', () => abortFrom(timeoutSignal), { once: true });
  }
  return controller.signal;
}

export async function auditedScientificFetch<T>(
  sourceApi: ScientificSourceApi,
  rawUrl: string,
  license: string,
  init?: RequestInit,
): Promise<AuditedFetchResult<T>> {
  const validatedUrl = assertAllowedScientificUrl(rawUrl);
  const method = (init?.method ?? 'GET').toUpperCase();
  const bodySuffix = typeof init?.body === 'string' ? `:${init.body}` : '';
  const cacheKey = `${method}:${validatedUrl.toString()}${bodySuffix}`;

  if (memoryResponseCache.has(cacheKey)) {
    const provenance: ScientificProvenanceEntry = {
      id: `prov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sourceApi,
      requestUrl: validatedUrl.toString(),
      timestampIso: new Date().toISOString(),
      latencyMs: 0,
      fromCache: true,
      status: 'ok',
      license,
    };
    recordProvenance(provenance);
    return { data: memoryResponseCache.get(cacheKey) as T, provenance };
  }

  const timeoutMs =
    sourceApi === 'GPlates' || sourceApi === 'OpenTreeOfLife' ? 10000 : 8000;
  const sanitizedHeaders = sanitizeRequestHeaders(init?.headers);
  const mergedSignal = buildMergedAbortSignal(init?.signal, timeoutMs);

  const fetchInit: RequestInit = {
    ...init,
    method,
    signal: mergedSignal,
  };
  if (sanitizedHeaders) {
    fetchInit.headers = sanitizedHeaders;
  } else {
    delete fetchInit.headers;
  }

  const startMs = performance.now();
  try {
    const response = await fetch(validatedUrl.toString(), fetchInit);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${validatedUrl.hostname}`);
    }

    const data = (await response.json()) as T;
    const latencyMs = Math.round(performance.now() - startMs);
    setBoundedResponseCache(cacheKey, data);

    const provenance: ScientificProvenanceEntry = {
      id: `prov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sourceApi,
      requestUrl: validatedUrl.toString(),
      timestampIso: new Date().toISOString(),
      latencyMs,
      fromCache: false,
      status: 'ok',
      license,
    };
    recordProvenance(provenance);
    return { data, provenance };
  } catch (error) {
    const latencyMs = Math.round(performance.now() - startMs);
    const provenance: ScientificProvenanceEntry = {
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
    recordProvenance(provenance);
    throw error;
  }
}

export const scientificApiClient: ScientificApiClientContract = {
  auditedFetch: auditedScientificFetch,
  getProvenanceLedger,
  clearCache: clearScientificCache,
};

// ============================================================================
// LEGACY GRAFT HELPERS (Preserved until Milestone 2 removes legacy App.tsx)
// ============================================================================

export function restorePersistedGraftedNodes(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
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
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(STORAGE_KEY_GRAFTED);
    const list: CladeNode[] = raw ? (JSON.parse(raw) as CladeNode[]) : [];
    const filtered = list.filter((n) => n.id !== node.id);
    filtered.push(node);
    localStorage.setItem(STORAGE_KEY_GRAFTED, JSON.stringify(filtered.slice(-60)));
  } catch {
    // Ignore storage quota errors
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
      'GBIF',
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
      commonName: sanitizeVernacularCommonName(gbifHint.commonName) ?? gbifHint.scientificName,
      rank: (gbifHint.rank as TaxonomicRank) || 'species',
      parentId: matchedParentId,
      sisterCladeIds: [],
      childIds: [],
      extinct: false,
      diagnosticTraits: [
        `Resolved via GBIF Backbone Taxonomy (${[gbifHint.class, gbifHint.order, gbifHint.family].filter(Boolean).join(' -> ')})`,
      ],
      diet: 'varied',
      stratigraphy: {
        era: 'Cenozoic',
        period: 'Quaternary-Modern',
        epoch: 'Pleistocene-Holocene',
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

  if (!primary || typeof primary.taxon_name !== 'string' || !primary.taxon_name.trim()) return null;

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
      sanitizeVernacularCommonName(primary.common_name) ??
      sanitizeVernacularCommonName(gbifHint?.commonName) ??
      primary.taxon_name,
    rank: mappedRank,
    parentId: matchedParentId,
    sisterCladeIds: [],
    childIds: [],
    extinct: primary.is_extant !== 'extant',
    diagnosticTraits: [
      `Live-resolved from Paleobiology Database (Taxon #${primary.taxon_no})`,
      `Classification: ${[primary.class, primary.order, primary.family].filter(Boolean).join(' -> ') || 'Bilateria'}`,
    ],
    diet: (primary.diet as CladeNode['diet']) || 'varied',
    stratigraphy: {
      era,
      period: earlyMa > 252 ? 'Paleozoic' : earlyMa > 145 ? 'Jurassic/Triassic' : earlyMa > 66 ? 'Cretaceous' : 'Cenozoic',
      epoch: `${earlyMa}-${lateMa} Ma`,
      stage: 'PBDB Stratigraphic Range',
      earlyAgeMa: earlyMa,
      lateAgeMa: lateMa,
      icsColorHex: '#38bdf8',
    },
    paleogeographySummary: `Dynamically fetched from Paleobiology Database (${earlyMa}-${lateMa} Ma).`,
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
      if (typeof ch.taxon_name !== 'string' || !ch.taxon_name.trim()) continue;
      const chId = `pbdb_${ch.taxon_no}`;
      if (!CANONICAL_CLADES[chId]) {
        const chEarly = Number((ch.firstapp_max_ma ?? earlyMa).toFixed(1));
        const chLate = Number((ch.lastapp_min_ma ?? lateMa).toFixed(1));
        const childNode: CladeNode = {
          id: chId,
          scientificName: ch.taxon_name,
          commonName: sanitizeVernacularCommonName(ch.common_name) ?? ch.taxon_name,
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
          paleogeographySummary: `Recorded in PBDB (${chEarly}-${chLate} Ma).`,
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

// ============================================================================
// WEB-NATIVE PALEONTOLOGY, PALEOGEOGRAPHY, SILHOUETTE & OTOL HELPERS
// ============================================================================

export interface PbdbStratigraphyBounds {
  readonly earlyAgeMa: number;
  readonly lateAgeMa: number;
  readonly allowGenusFallback?: boolean;
}

/**
 * Resolves a non-empty taxonomic name from a PBDB occurrence record.
 * Open-nomenclature / informal occurrences may omit `accepted_name` and only
 * carry `identified_name` (or neither on unidentified collections).
 */
export function resolvePbdbOccurrenceTaxonName(
  rec: {
    accepted_name?: unknown;
    identified_name?: unknown;
    taxon_name?: unknown;
  },
  fallback?: string,
): string | null {
  for (const candidate of [rec.accepted_name, rec.identified_name, rec.taxon_name, fallback]) {
    if (typeof candidate !== 'string') continue;
    const cleaned = candidate.trim().replace(/^["']+|["']+$/g, '').trim();
    if (cleaned.length > 0) return cleaned;
  }
  return null;
}

/**
 * Parses numeric or decimal-string coordinates/ages returned by PBDB v1.2 JSON
 * (PBDB serializes modern `lat`/`lng` as strings such as `"47.536201"`).
 */
function parsePbdbNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export async function fetchPbdbPaleoLocalities(
  taxonName: string,
  signal?: AbortSignal,
  bounds?: PbdbStratigraphyBounds,
): Promise<PaleoLocality[]> {
  const cleanedName = inlineCleanTaxonName(taxonName);
  if (!cleanedName) return [];

  const hasValidBounds =
    bounds !== undefined &&
    Number.isFinite(bounds.earlyAgeMa) &&
    Number.isFinite(bounds.lateAgeMa) &&
    bounds.earlyAgeMa > 0 &&
    bounds.earlyAgeMa >= bounds.lateAgeMa;

  const tolMa = hasValidBounds ? Math.max(0.05, bounds.earlyAgeMa * 0.15) : 0;
  const minAcceptedMa = hasValidBounds ? Math.max(0, bounds.lateAgeMa - tolMa) : 0;
  const maxAcceptedMa = hasValidBounds ? bounds.earlyAgeMa + tolMa : Infinity;

  interface PbdbOccRecord {
    occurrence_no?: number | string;
    accepted_name?: string;
    identified_name?: string;
    taxon_name?: string;
    lat?: number | string;
    lng?: number | string;
    paleolat?: number | string;
    paleolng?: number | string;
    max_ma?: number | string;
    min_ma?: number | string;
    formation?: string;
    early_interval?: string;
  }

  const runQuery = async (baseName: string): Promise<PaleoLocality[]> => {
    const params = new URLSearchParams({
      base_name: baseName,
      show: 'coords,paleoloc,time,strat',
      limit: '150',
      vocab: 'pbdb',
    });
    const url = `https://paleobiodb.org/data1.2/occs/list.json?${params.toString()}`;
    const { data } = await auditedScientificFetch<{ records: PbdbOccRecord[] }>(
      'PBDB',
      url,
      'CC BY 4.0 (Paleobiology Database)',
      signal ? { signal } : undefined,
    );

    const results: PaleoLocality[] = [];
    const records = data.records ?? [];
    for (let idx = 0; idx < records.length; idx++) {
      const r = records[idx];
      if (!r) continue;
      const paleoLat = parsePbdbNumber(r.paleolat);
      const paleoLng = parsePbdbNumber(r.paleolng);
      if (paleoLat === null || paleoLng === null) continue;

      const resolvedName = resolvePbdbOccurrenceTaxonName(r, cleanedName);
      if (!resolvedName) continue;

      const parsedMaxMa = parsePbdbNumber(r.max_ma);
      const parsedMinMa = parsePbdbNumber(r.min_ma);
      const rawMaxMa = parsedMaxMa ?? (hasValidBounds ? bounds.earlyAgeMa : 66);
      const rawMinMa = parsedMinMa ?? rawMaxMa;
      const intervalMin = Math.min(rawMinMa, rawMaxMa);
      const intervalMax = Math.max(rawMinMa, rawMaxMa);

      let ageMa: number;
      if (hasValidBounds) {
        // Discard occurrences whose interval does not overlap the taxon's known range
        if (intervalMax < minAcceptedMa || intervalMin > maxAcceptedMa) {
          continue;
        }
        // Clamp broad PBDB epoch bins (e.g. Pliocene–Holocene 5.33–0 Ma on H. sapiens)
        const clampedMin = Math.max(intervalMin, bounds.lateAgeMa);
        const clampedMax =
          clampedMin <= bounds.earlyAgeMa
            ? Math.min(intervalMax, bounds.earlyAgeMa)
            : Math.min(intervalMax, bounds.earlyAgeMa + tolMa);
        const mid = (clampedMin + Math.max(clampedMin, clampedMax)) / 2;
        ageMa = mid < 1 ? Number(mid.toFixed(2)) : Number(mid.toFixed(1));
      } else {
        const mid = (intervalMax + intervalMin) / 2;
        ageMa = mid < 1 ? Number(mid.toFixed(2)) : Number(mid.toFixed(1));
      }

      const modernLat = parsePbdbNumber(r.lat) ?? paleoLat;
      const modernLng = parsePbdbNumber(r.lng) ?? paleoLng;
      results.push({
        occurrenceId:
          r.occurrence_no != null ? String(r.occurrence_no) : `pbdb_p_${baseName}_${idx}`,
        taxonName: resolvedName,
        modernLat,
        modernLng,
        paleoLat,
        paleoLng,
        ageMa,
        formation: r.formation ?? r.early_interval,
      });
    }
    return results;
  };

  const primary = await runQuery(cleanedName);
  if (primary.length > 0) return primary;

  if (bounds?.allowGenusFallback === false) {
    return [];
  }

  const genusToken = cleanedName.split(/\s+/)[0] ?? '';
  if (genusToken && genusToken.toLowerCase() !== cleanedName.toLowerCase()) {
    return runQuery(genusToken);
  }
  return [];
}

/**
 * Fetches representative fossil occurrences from PBDB within a quantized stratigraphic
 * window around `ageMa` (0.02..580 Ma) so responses cache deterministically.
 */
export async function fetchPbdbHorizonLocalities(
  ageMa: number,
  signal?: AbortSignal,
): Promise<PaleoLocality[]> {
  if (!Number.isFinite(ageMa) || ageMa < 0.02 || ageMa > 580) {
    return [];
  }

  let binSize: number;
  if (ageMa < 10) {
    binSize = 1;
  } else if (ageMa < 100) {
    binSize = 5;
  } else if (ageMa < 300) {
    binSize = 10;
  } else {
    binSize = 20;
  }

  const bucketStart = Math.floor(ageMa / binSize) * binSize;
  const bucketMinMa = Math.max(0, Number(bucketStart.toFixed(1)));
  const bucketMaxMa = Number(Math.min(580, bucketStart + binSize).toFixed(1));

  const params = new URLSearchParams({
    min_ma: String(bucketMinMa),
    max_ma: String(bucketMaxMa),
    show: 'coords,paleoloc,time,strat',
    limit: '60',
    vocab: 'pbdb',
  });
  const url = `https://paleobiodb.org/data1.2/occs/list.json?${params.toString()}`;

  interface PbdbOccRecord {
    occurrence_no?: number | string;
    accepted_name?: string;
    identified_name?: string;
    taxon_name?: string;
    lat?: number | string;
    lng?: number | string;
    paleolat?: number | string;
    paleolng?: number | string;
    max_ma?: number | string;
    min_ma?: number | string;
    formation?: string;
    early_interval?: string;
  }

  const { data } = await auditedScientificFetch<{ records: PbdbOccRecord[] }>(
    'PBDB',
    url,
    'CC BY 4.0 (Paleobiology Database)',
    signal ? { signal } : undefined,
  );

  const results: PaleoLocality[] = [];
  const records = data.records ?? [];
  for (let idx = 0; idx < records.length; idx++) {
    const r = records[idx];
    if (!r) continue;
    const paleoLat = parsePbdbNumber(r.paleolat);
    const paleoLng = parsePbdbNumber(r.paleolng);
    if (paleoLat === null || paleoLng === null) continue;

    const resolvedName = resolvePbdbOccurrenceTaxonName(r);
    if (!resolvedName) continue;

    const rawMax = parsePbdbNumber(r.max_ma) ?? ageMa;
    const rawMin = parsePbdbNumber(r.min_ma) ?? rawMax;
    const recMaxMa = Math.max(rawMin, rawMax);
    const recMinMa = Math.min(rawMin, rawMax);
    if (recMaxMa < bucketMinMa || recMinMa > bucketMaxMa) continue;

    const clampedMinMa = Math.max(bucketMinMa, Math.min(bucketMaxMa, recMinMa));
    const clampedMaxMa = Math.max(clampedMinMa, Math.min(bucketMaxMa, recMaxMa));
    const mid = (clampedMaxMa + clampedMinMa) / 2;

    results.push({
      occurrenceId: r.occurrence_no != null ? String(r.occurrence_no) : `pbdb_h_${ageMa}_${idx}`,
      taxonName: resolvedName,
      modernLat: parsePbdbNumber(r.lat) ?? paleoLat,
      modernLng: parsePbdbNumber(r.lng) ?? paleoLng,
      paleoLat,
      paleoLng,
      ageMa: mid < 1 ? Number(mid.toFixed(2)) : Number(mid.toFixed(1)),
      formation: r.formation ?? r.early_interval,
    });
  }
  return results;
}

export interface GplatesLandPolygon {
  readonly d: string;
  readonly absLat: number;
}

export interface GplatesPaleogeographyResult {
  readonly ageMa: number;
  readonly landPolygons: readonly GplatesLandPolygon[];
  readonly landPolygonPaths: readonly string[];
  readonly coastlinePaths: readonly string[];
}

export interface MacrostratIntervalSummary {
  readonly name: string;
  readonly intType: string;
  readonly color: string;
  readonly bAge: number;
  readonly tAge: number;
}

/**
 * Queries Macrostrat v2 chronostratigraphic interval definitions for `ageMa`
 * and selects the finest-resolution matching ICS stage/epoch/period.
 */
export async function fetchMacrostratInterval(
  ageMa: number,
  signal?: AbortSignal,
): Promise<MacrostratIntervalSummary | null> {
  if (!Number.isFinite(ageMa) || ageMa < 0 || ageMa > 4200) return null;
  const snappedAge = ageMa < 5 ? Number(ageMa.toFixed(1)) : Math.round(ageMa);
  const url = `https://macrostrat.org/api/v2/defs/intervals?age=${snappedAge}`;

  interface MacrostratIntervalRecord {
    name?: string;
    type?: string;
    int_type?: string;
    color?: string;
    b_age?: number;
    t_age?: number;
  }

  const { data } = await auditedScientificFetch<{
    success?: { data?: MacrostratIntervalRecord[] };
  }>(
    'Macrostrat',
    url,
    'CC BY 4.0 (Macrostrat)',
    signal ? { signal } : undefined,
  );

  const candidates = (data.success?.data ?? []).filter(
    (rec): rec is MacrostratIntervalRecord & { name: string; color: string; b_age: number; t_age: number } =>
      typeof rec.name === 'string' &&
      rec.name.length > 0 &&
      typeof rec.color === 'string' &&
      rec.color.length > 0 &&
      typeof rec.b_age === 'number' &&
      typeof rec.t_age === 'number',
  );

  if (candidates.length === 0) return null;

  const PREFERRED_ICS_TYPES = new Set([
    'age',
    'stage',
    'epoch',
    'subepoch',
    'period',
    'era',
    'eon',
  ]);
  const icsCandidates = candidates.filter((rec) =>
    PREFERRED_ICS_TYPES.has((rec.int_type ?? rec.type ?? '').toLowerCase()),
  );
  const pool = icsCandidates.length > 0 ? icsCandidates : candidates;

  pool.sort((a, b) => {
    if (snappedAge > 0) {
      const aEndsAtBoundary = Math.abs(a.t_age - snappedAge) < 0.05;
      const bEndsAtBoundary = Math.abs(b.t_age - snappedAge) < 0.05;
      if (aEndsAtBoundary !== bEndsAtBoundary) {
        return aEndsAtBoundary ? -1 : 1;
      }
    }
    return (a.b_age - a.t_age) - (b.b_age - b.t_age);
  });
  const best = pool[0]!;
  return {
    name: best.name,
    intType: best.int_type ?? best.type ?? 'interval',
    color: best.color,
    bAge: Number(best.b_age.toFixed(2)),
    tAge: Number(best.t_age.toFixed(2)),
  };
}

/**
 * Fetches reconstructed continental coastlines (GeoJSON) at `ageMa` from GPlates Web Service
 * and converts ALL visible features into separated filled land polygons and coastline strokes
 * for Natural Earth projection [0..720, 0..360] with antimeridian & polar-cap safety.
 */
export async function fetchGplatesPaleogeography(
  ageMa: number,
  signal?: AbortSignal,
): Promise<GplatesPaleogeographyResult> {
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
    signal ? { signal } : undefined,
  );

  const landPolygons: GplatesLandPolygon[] = [];
  const landPolygonPaths: string[] = [];
  const coastlinePaths: string[] = [];

  const clampLat = (lat: number): number => Math.max(-89.8, Math.min(89.8, lat));

  const isTinyRing = (pts: [number, number][]): boolean => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return maxX - minX < 0.35 && maxY - minY < 0.35;
  };

  const processRing = (ring: number[][], isClosedPolygon: boolean): void => {
    if (!Array.isArray(ring) || ring.length < 2) return;
    const validPts: [number, number][] = [];
    for (const pt of ring) {
      if (Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
        validPts.push([normalizeLng(pt[0]!), clampLat(pt[1]!)]);
      }
    }
    if (validPts.length < 2) return;

    const svgPts = validPts.map(([lng, lat]) => projectGeoToSvg(lng, lat));
    if (isTinyRing(svgPts)) return;

    if (isClosedPolygon && validPts.length >= 3) {
      const first = validPts[0]!;
      const last = validPts[validPts.length - 1]!;
      if (
        validPts.length >= 4 &&
        Math.abs(first[0] - last[0]) < 1e-6 &&
        Math.abs(first[1] - last[1]) < 1e-6
      ) {
        validPts.pop();
      }
      let latSum = 0;
      for (const [, lat] of validPts) {
        latSum += lat;
      }
      const absLat = Math.abs(latSum / validPts.length);
      const { fillPaths } = buildProjectedLandPaths(validPts);
      for (const d of fillPaths) {
        landPolygonPaths.push(d);
        landPolygons.push({ d, absLat });
      }
      return;
    }

    // Open LineString / MultiLineString: emit broken coastline stroke across dateline
    const segs: string[] = [];
    for (let i = 0; i < validPts.length; i++) {
      const [x, y] = svgPts[i]!;
      if (i === 0 || Math.abs(validPts[i]![0] - validPts[i - 1]![0]) > 180) {
        segs.push(`M${x},${y}`);
      } else {
        segs.push(`L${x},${y}`);
      }
    }
    if (segs.length > 0) {
      coastlinePaths.push(segs.join(' '));
    }
  };

  for (const feat of data.features ?? []) {
    const geom = feat.geometry;
    if (!geom) continue;
    if (geom.type === 'LineString') {
      processRing(geom.coordinates as number[][], false);
    } else if (geom.type === 'MultiLineString') {
      for (const line of geom.coordinates as number[][][]) {
        processRing(line, false);
      }
    } else if (geom.type === 'Polygon') {
      for (const ring of geom.coordinates as number[][][]) {
        processRing(ring, true);
      }
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates as number[][][][]) {
        for (const ring of poly) {
          processRing(ring, true);
        }
      }
    }
  }

  return {
    ageMa: clampedAge,
    landPolygons,
    landPolygonPaths,
    coastlinePaths,
  };
}

/**
 * Batch-reconstructs modern `[lng, lat]` coordinates to `ageMa` using GPlates
 * `MERDITH2021` so fossil markers and continent labels align precisely onto HD
 * GPlates coastlines. Deduplicates and sorts coordinates for deterministic caching.
 */
export async function fetchGplatesReconstructedPoints(
  modernCoords: readonly (readonly [number, number])[],
  ageMa: number,
  signal?: AbortSignal,
): Promise<ReadonlyMap<string, readonly [number, number] | null>> {
  const result = new Map<string, readonly [number, number] | null>();
  if (!Number.isFinite(ageMa) || ageMa > 750 || modernCoords.length === 0) {
    return result;
  }

  const clampedAge = Math.max(0, Math.min(750, Math.round(ageMa)));
  const clampLat = (lat: number): number => Math.max(-89.8, Math.min(89.8, lat));

  const roundCoord = (val: number): number => Number(val.toFixed(4));

  const uniqueMap = new Map<string, readonly [number, number]>();
  for (const pair of modernCoords) {
    if (!pair || pair.length < 2) continue;
    const [lng, lat] = pair;
    if (typeof lng !== 'number' || typeof lat !== 'number') continue;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    const normLng = roundCoord(normalizeLng(lng));
    const clampedLat = roundCoord(clampLat(lat));
    const key = makeCoordLookupKey(normLng, clampedLat);
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, [normLng, clampedLat]);
    }
  }

  if (uniqueMap.size === 0) {
    return result;
  }

  const sortedEntries = Array.from(uniqueMap.entries()).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );

  // Zero-network fast path at Present Day (0 Ma)
  if (clampedAge === 0) {
    for (const [key, coord] of sortedEntries) {
      result.set(key, coord);
    }
    return result;
  }

  interface GplatesMultiPointResponse {
    type?: string;
    coordinates?: readonly (readonly [number, number] | null)[];
  }

  const BATCH_SIZE = 40;
  for (let start = 0; start < sortedEntries.length; start += BATCH_SIZE) {
    const batch = sortedEntries.slice(start, start + BATCH_SIZE);
    const lons = batch.map(([, c]) => Number(c[0].toFixed(2))).join(',');
    const lats = batch.map(([, c]) => Number(c[1].toFixed(2))).join(',');
    const url = `https://gws.gplates.org/reconstruct/reconstruct_points/?lons=${lons}&lats=${lats}&time=${clampedAge}&model=MERDITH2021&return_null_points`;

    const { data } = await auditedScientificFetch<GplatesMultiPointResponse>(
      'GPlates',
      url,
      'CC BY 4.0 (EarthByte / GPlates Web Service)',
      signal ? { signal } : undefined,
    );

    const coords = Array.isArray(data.coordinates) ? data.coordinates : [];
    for (let i = 0; i < batch.length; i++) {
      const key = batch[i]![0];
      const pt = coords[i];
      if (
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number' &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1])
      ) {
        result.set(key, [roundCoord(normalizeLng(pt[0])), roundCoord(clampLat(pt[1]))]);
      } else {
        result.set(key, null);
      }
    }
  }

  return result;
}

/**
 * Backward-compatible helper returning combined GPlates SVG `<path d="...">` strings.
 */
export async function fetchGplatesCoastlinesSvgPaths(
  ageMa: number,
  signal?: AbortSignal,
): Promise<string[]> {
  const result = await fetchGplatesPaleogeography(ageMa, signal);
  return [...result.landPolygonPaths, ...result.coastlinePaths];
}

/**
 * Resolves a vector or raster organism silhouette from PhyloPic API v2.
 */
export async function fetchPhylopicSilhouette(
  scientificName: string,
  signal?: AbortSignal,
): Promise<{ imageUrl: string; attribution: string; license: string } | null> {
  const clean = inlineCleanTaxonName(scientificName).split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!clean) return null;
  if (silhouetteCache.has(clean)) {
    return silhouetteCache.get(clean) ?? null;
  }

  try {
    if (cachedPhylopicBuild === null) {
      try {
        const { data: rootData } = await auditedScientificFetch<{ build?: number }>(
          'PhyloPic',
          'https://api.phylopic.org/',
          'CC0 / CC-BY (PhyloPic v2)',
          signal ? { signal } : undefined,
        );
        if (typeof rootData?.build === 'number') {
          cachedPhylopicBuild = rootData.build;
        }
      } catch {
        // Proceed without build param if root metadata fetch fails
      }
    }

    const params = new URLSearchParams({
      filter_name: clean,
      page: '0',
      embed_items: 'true',
      embed_primaryImage: 'true',
    });
    if (cachedPhylopicBuild !== null) {
      params.set('build', String(cachedPhylopicBuild));
    }
    const url = `https://api.phylopic.org/nodes?${params.toString()}`;
    interface PhyloPicPrimaryImage {
      attribution?: string;
      license?: string;
      _links?: {
        vectorFile?: { href: string };
        rasterFiles?: { href: string }[];
      };
    }
    interface PhyloPicResponse {
      _embedded?: {
        primaryImage?: PhyloPicPrimaryImage;
        items?: Array<{
          _embedded?: {
            primaryImage?: PhyloPicPrimaryImage;
          };
        }>;
      };
    }
    const { data } = await auditedScientificFetch<PhyloPicResponse>(
      'PhyloPic',
      url,
      'CC0 / CC-BY (PhyloPic v2)',
      signal ? { signal } : undefined,
    );
    const img =
      data._embedded?.items?.[0]?._embedded?.primaryImage ??
      data._embedded?.primaryImage;
    const href = img?._links?.vectorFile?.href ?? img?._links?.rasterFiles?.[0]?.href;
    if (!href) {
      silhouetteCache.set(clean, null);
      return null;
    }
    try {
      assertAllowedScientificMediaUrl(href);
    } catch {
      silhouetteCache.set(clean, null);
      return null;
    }
    const result = {
      imageUrl: href,
      attribution: img?.attribution || 'PhyloPic Open Silhouette',
      license: img?.license || 'CC0 / CC-BY (PhyloPic v2)',
    };
    silhouetteCache.set(clean, result);
    return result;
  } catch {
    silhouetteCache.set(clean, null);
    return null;
  }
}

export interface OtolMrcaResult {
  mrcaName: string;
  mrcaRank: string;
  ottId?: number;
  matchedLocalTaxonId?: string;
  matchedLocalCladeId?: string;
}

/**
 * Resolves two taxa via Open Tree of Life v3 TNRS (`tnrs/match_names`) and queries
 * `tree_of_life/mrca` for their synthetic-tree Most Recent Common Ancestor.
 */
export async function fetchOtolSyntheticMrca(
  taxonA: Pick<TaxonNode, 'scientificName' | 'ottId'>,
  taxonB: Pick<TaxonNode, 'scientificName' | 'ottId'>,
  signal?: AbortSignal,
): Promise<(OtolMrcaResult & OnlineMrcaVerificationResult) | null> {
  const nameA = inlineCleanTaxonName(taxonA.scientificName);
  const nameB = inlineCleanTaxonName(taxonB.scientificName);
  if (!nameA || !nameB) return null;

  interface OtolTnrsResponse {
    results?: {
      name?: string;
      matches?: {
        taxon?: {
          ott_id?: number;
          name?: string;
          rank?: string;
        };
      }[];
    }[];
  }

  let ottIdA = taxonA.ottId;
  let ottIdB = taxonB.ottId;

  if (!ottIdA || !ottIdB) {
    const { data: tnrsData } = await auditedScientificFetch<OtolTnrsResponse>(
      'OpenTreeOfLife',
      'https://api.opentreeoflife.org/v3/tnrs/match_names',
      'CC0 1.0 (Open Tree of Life v3 TNRS)',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ names: [nameA, nameB], do_approximate_matching: false }),
        signal,
      },
    );
    const results = tnrsData.results ?? [];
    for (const r of results) {
      const matchedOtt = r.matches?.[0]?.taxon?.ott_id;
      if (!matchedOtt) continue;
      if (r.name?.toLowerCase() === nameA.toLowerCase()) ottIdA = matchedOtt;
      if (r.name?.toLowerCase() === nameB.toLowerCase()) ottIdB = matchedOtt;
    }
    if (!ottIdA && results[0]?.matches?.[0]?.taxon?.ott_id) {
      ottIdA = results[0].matches[0].taxon.ott_id;
    }
    if (!ottIdB && results[1]?.matches?.[0]?.taxon?.ott_id) {
      ottIdB = results[1].matches[0].taxon.ott_id;
    }
  }

  if (!ottIdA || !ottIdB) return null;

  interface OtolMrcaResponse {
    mrca?: {
      node_id?: string;
      taxon?: {
        ott_id?: number;
        name?: string;
        rank?: string;
      };
    };
    nearest_taxon?: {
      ott_id?: number;
      name?: string;
      rank?: string;
    };
  }

  const { data: mrcaData } = await auditedScientificFetch<OtolMrcaResponse>(
    'OpenTreeOfLife',
    'https://api.opentreeoflife.org/v3/tree_of_life/mrca',
    'CC0 1.0 (Open Tree of Life v3 Synthetic Tree)',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ott_ids: [ottIdA, ottIdB] }),
      signal,
    },
  );

  const taxonObj = mrcaData.mrca?.taxon ?? mrcaData.nearest_taxon;
  const mrcaName = taxonObj?.name ?? mrcaData.mrca?.node_id;
  if (!mrcaName) return null;

  const mrcaRank = taxonObj?.rank || 'clade';
  const ottId = taxonObj?.ott_id;

  const matchedDbTaxon = taxonomyDatabase.findTaxonByScientificName(mrcaName);
  const matchedLegacyClade = Object.values(CANONICAL_CLADES).find((c) =>
    c.scientificName.toLowerCase().includes(mrcaName.toLowerCase()),
  );

  return {
    mrcaName,
    mrcaRank,
    ottId,
    matchedLocalTaxonId: matchedDbTaxon?.id,
    matchedLocalCladeId: matchedLegacyClade?.id ?? matchedDbTaxon?.id,
  };
}
