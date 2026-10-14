import type { PaleoLocality, ProvenanceRecord } from '../types/lineage.ts';

/**
 * Audited, Privacy-Hardened Scientific API Gateway
 * Enforces an explicit domain allowlist, request timeouts, deterministic local caching,
 * and a transparent provenance log for effortless troubleshooting.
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

const provenanceLedger: ProvenanceRecord[] = [];
const memoryResponseCache = new Map<string, unknown>();

export function getProvenanceLedger(): readonly ProvenanceRecord[] {
  return provenanceLedger;
}

export function clearScientificCache(): void {
  memoryResponseCache.clear();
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

/**
 * Fetches fossil occurrences with plate-reconstructed paleocoordinates (`paleolat`, `paleolng`)
 * from the Paleobiology Database (PBDB) Data Service v1.2.
 */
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
 * Fetches reconstructed continental coastlines (GeoJSON) at `ageMa` from GPlates Web Service.
 */
export async function fetchGplatesCoastlinesGeoJson(ageMa: number): Promise<unknown> {
  const clampedAge = Math.max(0, Math.min(750, Math.round(ageMa)));
  const url = `https://gws.gplates.org/reconstruct/coastlines/?time=${clampedAge}&model=MERDITH2021`;
  const { data } = await auditedScientificFetch<unknown>(
    'GPlates',
    url,
    'CC BY 4.0 (EarthByte / GPlates Web Service)',
  );
  return data;
}
