import { CANONICAL_CLADES, CANONICAL_SPLITS } from '../data/canonicalSplits.ts';
import {
  LEGACY_ID_ALIASES,
  SEED_TAXA_BY_ID,
  resolveLegacyTaxonId,
} from '../data/seedTaxa/index.ts';
import { VERNACULAR_SYNONYM_MAP } from '../services/scientificApiClient.ts';
import type {
  CladeNode,
  ExplorerState,
  GeologicalEra,
  GeologicalPeriodFilter,
  MainStageViewMode,
  StratigraphicInterval,
  TaxonomicRank,
} from '../types/lineage.ts';
import type {
  AppMode,
  DomainId,
  FieldGuideCollectionTab,
  TaxonNode,
  TaxonRankId,
} from './contracts.ts';
import {
  MAX_AGE_MA,
  PERIOD_BOUNDS,
  ageMaToGeologicalPeriod,
  getCladeGeologicalPeriod,
  getRepresentativeAgeMa,
} from './geochronology.ts';
import { type CladeRegistry, matchesSearchQuery } from './phylogeny.ts';
import type {
  BackNavigationAction,
  FieldGuideViewLens,
  OverlaySheetId,
  PwaRouteState,
  UrlStateCodecContract,
} from './routeContracts.ts';

/**
 * Pure URL query-parameter parser, serializer, back-navigation resolver, and
 * temporal adapter for the mobile-first PWA. Free of DOM and `window` access.
 */

export const DEFAULT_PWA_ROUTE_STATE: PwaRouteState = {
  mode: 'explore',
  selectedTaxonId: 'homo-sapiens',
  compareTaxonId: null,
  activeSheet: null,
  activeJourneyId: null,
  activeJourneyStep: 0,
  scrubbedAgeMa: null,
  periodFilter: 'all',
  domainFilter: null,
  fieldGuideTab: 'discovered',
  fieldGuideLens: 'grid',
};

const VALID_APP_MODES = new Set<AppMode>([
  'explore',
  'journeys',
  'game',
  'field-guide',
]);

const VALID_OVERLAY_SHEETS = new Set<OverlaySheetId>([
  'search',
  'compare',
  'lineage',
  'paleomap',
  'about',
]);

const VALID_DOMAINS = new Set<DomainId>([
  'ANIMAL',
  'PLANT',
  'FUNGI',
  'BACTERIA',
  'ARCHAEA',
  'PROTIST',
  'ROOT',
]);

const VALID_FIELD_GUIDE_TABS = new Set<FieldGuideCollectionTab>([
  'discovered',
  'bookmarked',
  'milestones',
  'all',
]);

const VALID_FIELD_GUIDE_LENSES = new Set<FieldGuideViewLens>(['grid', 'matrix']);

const VALID_PERIODS = new Set<GeologicalPeriodFilter>(
  Object.keys(PERIOD_BOUNDS) as GeologicalPeriodFilter[],
);

const PERIOD_BY_LOWERCASE = new Map<string, GeologicalPeriodFilter>(
  (Object.keys(PERIOD_BOUNDS) as GeologicalPeriodFilter[]).map((period) => [
    period.toLowerCase(),
    period,
  ]),
);

const VALID_VIEWS = new Set<MainStageViewMode>(['zoom', 'windows', 'splits']);

function hasOwn(
  record: Readonly<Record<string, unknown>>,
  key: string,
): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function resolveTaxonIdFromParam(
  rawParam: string,
  taxaById?: Readonly<Record<string, TaxonNode>>,
): string | null {
  const trimmed = rawParam.trim();
  if (!trimmed) return null;

  const registry = taxaById ?? SEED_TAXA_BY_ID;
  const lower = trimmed.toLowerCase();

  // 1. Check LEGACY_ID_ALIASES and verify the resolved canonical ID exists in `registry`
  const hasAlias =
    hasOwn(LEGACY_ID_ALIASES, trimmed) || hasOwn(LEGACY_ID_ALIASES, lower);
  if (hasAlias) {
    const aliasedId = resolveLegacyTaxonId(trimmed);
    if (hasOwn(registry, aliasedId)) {
      return aliasedId;
    }
  }

  // 2. Direct exact ID match in `registry`
  if (hasOwn(registry, trimmed)) {
    return trimmed;
  }
  if (hasOwn(registry, lower)) {
    return lower;
  }

  // 3. Vernacular synonym & scientific/common name resolution
  const mappedSynonym = VERNACULAR_SYNONYM_MAP[lower]?.toLowerCase();
  const nodes = Object.values(registry);

  const exactSci = nodes.find((node) => {
    const sciLower = node.scientificName.toLowerCase();
    return (
      sciLower === lower ||
      sciLower.startsWith(`${lower} `) ||
      (mappedSynonym !== undefined &&
        (sciLower === mappedSynonym || sciLower.startsWith(`${mappedSynonym} `)))
    );
  });
  if (exactSci) {
    return exactSci.id;
  }

  const exactCommon = nodes.find(
    (node) => node.commonName !== null && node.commonName.toLowerCase() === lower,
  );
  if (exactCommon) {
    return exactCommon.id;
  }

  const substringMatch = nodes.find(
    (node) =>
      node.scientificName.toLowerCase().includes(lower) ||
      (node.commonName !== null && node.commonName.toLowerCase().includes(lower)),
  );
  return substringMatch ? substringMatch.id : null;
}

export function parseSearchQueryParam(rawSearch: string): string | null {
  const cleanSearch = rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch;
  const params = new URLSearchParams(cleanSearch);
  const rawQuery = params.get('q');
  if (!rawQuery) return null;
  const trimmed = rawQuery.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseUrlSearch(
  rawSearch: string,
  taxaById?: Readonly<Record<string, TaxonNode>>,
): Partial<PwaRouteState> {
  const cleanSearch = rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch;
  const params = new URLSearchParams(cleanSearch);
  const result: { -readonly [K in keyof PwaRouteState]?: PwaRouteState[K] } = {};

  // `?mode=` wins over legacy `?view=` if both appear
  const rawMode = params.get('mode')?.trim() as AppMode | undefined;
  const hasExplicitMode = Boolean(rawMode && VALID_APP_MODES.has(rawMode));
  if (hasExplicitMode && rawMode) {
    result.mode = rawMode;
  } else {
    const legacyView = params.get('view')?.trim() as MainStageViewMode | undefined;
    if (legacyView === 'windows') {
      result.mode = 'field-guide';
      result.fieldGuideLens = 'matrix';
    } else if (legacyView === 'splits') {
      result.mode = 'journeys';
    } else if (legacyView === 'zoom') {
      result.mode = 'explore';
    }
  }

  const rawTaxon = params.get('taxon') ?? params.get('clade');
  if (rawTaxon) {
    const resolvedTaxon = resolveTaxonIdFromParam(rawTaxon, taxaById);
    if (resolvedTaxon) {
      result.selectedTaxonId = resolvedTaxon;
    }
  }

  const rawCompare = params.get('compare');
  if (rawCompare) {
    const resolvedCompare = resolveTaxonIdFromParam(rawCompare, taxaById);
    if (resolvedCompare) {
      result.compareTaxonId = resolvedCompare;
    }
  }

  const rawSheet = params.get('sheet')?.trim() as OverlaySheetId | undefined;
  if (rawSheet && VALID_OVERLAY_SHEETS.has(rawSheet)) {
    result.activeSheet = rawSheet;
  }

  const rawJourney = params.get('journey')?.trim();
  if (rawJourney && rawJourney.length > 0) {
    result.activeJourneyId = rawJourney;
  }

  const rawStep = params.get('step')?.trim();
  if (rawStep && /^\d+$/.test(rawStep)) {
    const parsedStep = Number(rawStep);
    if (Number.isSafeInteger(parsedStep) && parsedStep >= 0) {
      result.activeJourneyStep = parsedStep;
    }
  }

  const rawAge = params.get('age')?.trim();
  if (rawAge && rawAge.length > 0) {
    const parsedAge = Number(rawAge);
    if (Number.isFinite(parsedAge) && parsedAge >= 0 && parsedAge <= MAX_AGE_MA) {
      result.scrubbedAgeMa =
        parsedAge < 10 ? Number(parsedAge.toFixed(2)) : Number(parsedAge.toFixed(1));
    }
  }

  const rawPeriod = params.get('period')?.trim();
  const normalizedPeriod = rawPeriod
    ? PERIOD_BY_LOWERCASE.get(rawPeriod.toLowerCase())
    : undefined;
  if (normalizedPeriod) {
    result.periodFilter = normalizedPeriod;
  }

  const rawDomain = params.get('domain')?.trim().toUpperCase() as DomainId | undefined;
  if (rawDomain && VALID_DOMAINS.has(rawDomain)) {
    result.domainFilter = rawDomain;
  }

  const rawCollection = params.get('collection')?.trim() as FieldGuideCollectionTab | undefined;
  if (rawCollection && VALID_FIELD_GUIDE_TABS.has(rawCollection)) {
    result.fieldGuideTab = rawCollection;
  }

  const rawLens = params.get('lens')?.trim() as FieldGuideViewLens | undefined;
  if (rawLens && VALID_FIELD_GUIDE_LENSES.has(rawLens)) {
    result.fieldGuideLens = rawLens;
  }

  return result;
}

export function formatUrlSearch(state: PwaRouteState): string {
  const params = new URLSearchParams();

  if (state.mode !== DEFAULT_PWA_ROUTE_STATE.mode) {
    params.set('mode', state.mode);
  }
  if (
    state.selectedTaxonId &&
    state.selectedTaxonId !== DEFAULT_PWA_ROUTE_STATE.selectedTaxonId
  ) {
    params.set('taxon', state.selectedTaxonId);
  }
  if (state.compareTaxonId) {
    params.set('compare', state.compareTaxonId);
  }
  if (state.activeSheet) {
    params.set('sheet', state.activeSheet);
  }
  if (state.activeJourneyId) {
    params.set('journey', state.activeJourneyId);
  }
  if (state.activeJourneyStep > 0) {
    params.set('step', String(Math.floor(state.activeJourneyStep)));
  }
  if (state.scrubbedAgeMa !== null && Number.isFinite(state.scrubbedAgeMa)) {
    const clamped = Math.max(0, Math.min(MAX_AGE_MA, state.scrubbedAgeMa));
    params.set('age', String(clamped));
  }
  if (state.periodFilter !== DEFAULT_PWA_ROUTE_STATE.periodFilter) {
    params.set('period', state.periodFilter);
  }
  if (state.domainFilter !== null) {
    params.set('domain', state.domainFilter);
  }
  if (state.fieldGuideTab !== DEFAULT_PWA_ROUTE_STATE.fieldGuideTab) {
    params.set('collection', state.fieldGuideTab);
  }
  if (state.fieldGuideLens !== DEFAULT_PWA_ROUTE_STATE.fieldGuideLens) {
    params.set('lens', state.fieldGuideLens);
  }

  const encoded = params.toString();
  return encoded.length > 0 ? `?${encoded}` : '';
}

export function resolveBackAction(
  activeSheet: OverlaySheetId | null,
  mode: AppMode,
  historyTrailIds: readonly string[],
): BackNavigationAction {
  if (activeSheet !== null) {
    return { type: 'close-sheet', closedSheet: activeSheet };
  }
  if (mode !== 'explore') {
    return { type: 'return-to-explore' };
  }
  if (historyTrailIds.length > 1) {
    const targetTaxonId = historyTrailIds[historyTrailIds.length - 2];
    if (targetTaxonId) {
      return { type: 'pop-taxon-history', targetTaxonId };
    }
  }
  return { type: 'noop' };
}

export const urlStateCodec: UrlStateCodecContract = {
  resolveTaxonIdFromParam,
  parseUrlSearch,
  formatUrlSearch,
  resolveBackAction,
};

function mapTaxonRankToLegacy(rank: TaxonRankId): TaxonomicRank {
  switch (rank) {
    case 'supergroup':
      return 'clade';
    case 'superphylum':
    case 'superdivision':
      return 'phylum';
    case 'subclass':
    case 'infraclass':
    case 'magnorder':
      return 'class';
    case 'parvorder':
      return 'infraorder';
    case 'subspecies':
      return 'species';
    default:
      return rank;
  }
}

function clampAgeMa(age: number): number {
  if (!Number.isFinite(age)) return 0;
  const clamped = Math.max(0, Math.min(MAX_AGE_MA, age));
  return clamped < 1 ? Number(clamped.toFixed(2)) : Number(clamped.toFixed(1));
}

function unitTokenToAgeMa(num: number, rawUnit: string): number {
  const unit = rawUnit.trim().toLowerCase();
  if (unit.startsWith('billion') || unit === 'bya' || unit === 'ga') {
    return num * 1000;
  }
  if (unit.startsWith('thousand') || unit === 'kya' || unit === 'ka') {
    return num * 0.001;
  }
  if (unit === 'bce' || unit === 'bc') {
    return (num + 2000) * 0.000001;
  }
  if (unit === 'bp' || unit.startsWith('year') || unit === 'ya') {
    return num * 0.000001;
  }
  // Default / 'million...' / 'mya' / 'ma'
  return num;
}

function clampParsedAgeMa(rawAgeMa: number): number {
  const clamped = clampAgeMa(rawAgeMa);
  if (clamped === 0 && rawAgeMa >= 0.001) {
    return 0.01;
  }
  return clamped;
}

function parseAgesFromText(rawText: string): [number, number] | null {
  const text = rawText.trim();
  if (!text) return null;

  const lower = text.toLowerCase();
  const tokenRegex =
    /(\d[\d,]*(?:\.\d+)?)\s*(billion\s+years?(?:\s+ago)?|bya|ga|million\s+years?(?:\s+ago)?|mya|ma|thousand\s+years?(?:\s+ago)?|kya|ka|bce|bc|bp|years?\s+ago|ya)?\b/gi;
  const rawTokens: { num: number; unit: string }[] = [];
  for (const m of text.matchAll(tokenRegex)) {
    const num = Number((m[1] ?? '').replace(/,/g, ''));
    if (!Number.isFinite(num) || num < 0) continue;
    rawTokens.push({ num, unit: (m[2] ?? '').trim().toLowerCase() });
  }
  if (rawTokens.length === 0) return null;

  // Inherit unit from the next token (e.g. "3.9 – 2.9 Million Years Ago") or fallback unit in string
  let fallbackUnit = '';
  for (let i = rawTokens.length - 1; i >= 0; i--) {
    if (rawTokens[i]!.unit) {
      fallbackUnit = rawTokens[i]!.unit;
      break;
    }
  }

  const values = rawTokens
    .map((tok, idx) => {
      let unit = tok.unit;
      if (!unit) {
        for (let j = idx + 1; j < rawTokens.length; j++) {
          if (rawTokens[j]!.unit) {
            unit = rawTokens[j]!.unit;
            break;
          }
        }
      }
      if (!unit) unit = fallbackUnit;
      return unitTokenToAgeMa(tok.num, unit);
    })
    .filter((v) => Number.isFinite(v) && v >= 0 && v <= MAX_AGE_MA);

  if (values.length === 0) return null;

  const hasPresent =
    lower.includes('present') ||
    lower.includes('extant') ||
    lower.includes('living');

  const first = clampParsedAgeMa(values[0] ?? 0);
  if (values.length >= 2) {
    const second = clampParsedAgeMa(values[1] ?? first);
    const early = Math.max(first, second);
    const late = hasPresent ? 0 : Math.min(first, second);
    return [early, late];
  }

  return [first, hasPresent ? 0 : first];
}

function ageMaToGeologicalEra(ageMa: number): GeologicalEra {
  if (ageMa > 541) return 'Precambrian';
  if (ageMa > 251.9) return 'Paleozoic';
  if (ageMa > 66.0) return 'Mesozoic';
  return 'Cenozoic';
}

function eraToDefaultHex(era: GeologicalEra): string {
  switch (era) {
    case 'Precambrian':
      return '#F0047F';
    case 'Paleozoic':
      return '#7FB874';
    case 'Mesozoic':
      return '#67C5CA';
    case 'Cenozoic':
      return '#F2C14E';
  }
}

export function getTaxonRepresentativeAgeMa(taxon: TaxonNode): number {
  if (taxon.stratigraphy) {
    const { earlyAgeMa, lateAgeMa, period } = taxon.stratigraphy;
    if (!taxon.isExtinct && lateAgeMa === 0) {
      if (period === 'Quaternary-Modern' || earlyAgeMa <= 10) {
        return 0;
      }
      return clampAgeMa(earlyAgeMa);
    }
    return clampAgeMa((earlyAgeMa + lateAgeMa) / 2);
  }

  const parsedRange = parseAgesFromText(taxon.temporalRange);
  if (parsedRange) {
    const [earlyAgeMa, lateAgeMa] = parsedRange;
    if (!taxon.isExtinct && lateAgeMa === 0) {
      if (earlyAgeMa <= 10) return 0;
      return clampAgeMa(earlyAgeMa);
    }
    return clampAgeMa((earlyAgeMa + lateAgeMa) / 2);
  }

  if (taxon.extinctionTime) {
    const parsedExt = parseAgesFromText(taxon.extinctionTime);
    if (parsedExt) {
      return clampAgeMa((parsedExt[0] + parsedExt[1]) / 2);
    }
  }

  return taxon.isExtinct ? 66 : 0;
}

/**
 * Default map horizon age when opening PaleoMap for a taxon:
 * - Extinct taxa snap to their extinction time (`lateAgeMa`).
 * - Extant species or shallow clades (`<= 10 Ma`) snap to Present Day (`0 Ma`).
 * - Deep extant clades snap to their origination age (`earlyAgeMa`).
 */
export function getTaxonMapDefaultAgeMa(taxon: TaxonNode): number {
  const shape = toCladeTemporalShape(taxon);
  if (taxon.isExtinct) {
    return shape.stratigraphy.lateAgeMa;
  }
  if (taxon.rank === 'species' || shape.stratigraphy.earlyAgeMa <= 10) {
    return 0;
  }
  return shape.stratigraphy.earlyAgeMa;
}

export function toCladeTemporalShape(taxon: TaxonNode): CladeNode {
  let stratigraphy: StratigraphicInterval;

  if (taxon.stratigraphy) {
    stratigraphy = { ...taxon.stratigraphy };
  } else {
    const repAge = getTaxonRepresentativeAgeMa(taxon);
    const parsedRange = parseAgesFromText(taxon.temporalRange);
    const parsedExt = taxon.extinctionTime
      ? parseAgesFromText(taxon.extinctionTime)
      : null;

    let earlyAgeMa = parsedRange
      ? parsedRange[0]
      : parsedExt
        ? parsedExt[0]
        : repAge;
    let lateAgeMa = parsedRange
      ? parsedRange[1]
      : parsedExt
        ? parsedExt[1]
        : taxon.isExtinct
          ? repAge
          : 0;

    if (!taxon.isExtinct) {
      lateAgeMa = 0;
    }
    if (earlyAgeMa < lateAgeMa) {
      earlyAgeMa = lateAgeMa;
    }

    const era = ageMaToGeologicalEra(repAge);
    const fallbackPeriod = ageMaToGeologicalPeriod(repAge);
    const periodLabel =
      taxon.geologicalPeriod && taxon.geologicalPeriod.trim().length > 0
        ? taxon.geologicalPeriod
        : fallbackPeriod;

    stratigraphy = {
      era,
      period: periodLabel,
      epoch: periodLabel,
      stage: periodLabel,
      earlyAgeMa: clampAgeMa(earlyAgeMa),
      lateAgeMa: clampAgeMa(lateAgeMa),
      icsColorHex: eraToDefaultHex(era),
    };
  }

  return {
    id: taxon.id,
    scientificName: taxon.scientificName,
    commonName: taxon.commonName ?? taxon.scientificName,
    rank: mapTaxonRankToLegacy(taxon.rank),
    parentId: taxon.parentId,
    sisterCladeIds: [],
    childIds: [...taxon.childrenIds],
    extinct: taxon.isExtinct,
    diagnosticTraits: taxon.synapomorphy ? [taxon.synapomorphy] : [],
    diet: 'varied',
    stratigraphy,
    paleogeographySummary: taxon.fossilOrDiscoveryLocation ?? taxon.habitat ?? '',
    pbdbTaxonNo: taxon.pbdbTaxonNo,
    ottId: taxon.ottId,
  };
}

// ============================================================================
// Temporary Backward-Compatible Legacy Exports (until Milestone 2 replaces App.tsx)
// ============================================================================

export type DeepLinkState = Pick<
  ExplorerState,
  | 'selectedCladeId'
  | 'activeView'
  | 'scrubbedAgeMa'
  | 'periodFilter'
  | 'activeSplitId'
  | 'compareCladeId'
>;

export function resolveCladeIdFromParam(
  rawParam: string,
  registry: CladeRegistry = CANONICAL_CLADES,
): string | null {
  const trimmed = rawParam.trim();
  if (!trimmed) return null;
  if (registry[trimmed]) return trimmed;

  const lower = trimmed.toLowerCase();
  const mappedSynonym = VERNACULAR_SYNONYM_MAP[lower]?.toLowerCase();

  const exactSci = Object.values(registry).find((c) => {
    const sciLower = c.scientificName.toLowerCase();
    return (
      sciLower === lower ||
      sciLower.startsWith(`${lower} `) ||
      (mappedSynonym !== undefined &&
        (sciLower === mappedSynonym || sciLower.startsWith(`${mappedSynonym} `)))
    );
  });
  if (exactSci) return exactSci.id;

  const fuzzy = Object.values(registry).find((c) => matchesSearchQuery(c, trimmed));
  return fuzzy ? fuzzy.id : null;
}

export function parseExplorerUrlSearch(
  rawSearch: string,
  registry: CladeRegistry = CANONICAL_CLADES,
): Partial<DeepLinkState> {
  const cleanSearch = rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch;
  const params = new URLSearchParams(cleanSearch);
  const result: Partial<DeepLinkState> = {};

  const taxonParam = params.get('taxon') ?? params.get('clade');
  let resolvedNode: CladeNode | undefined;
  if (taxonParam) {
    const resolvedId = resolveCladeIdFromParam(taxonParam, registry);
    if (resolvedId && registry[resolvedId]) {
      result.selectedCladeId = resolvedId;
      resolvedNode = registry[resolvedId];
    }
  }

  const compareParam = params.get('compare');
  if (compareParam) {
    const resolvedCompare = resolveCladeIdFromParam(compareParam, registry);
    if (resolvedCompare) {
      result.compareCladeId = resolvedCompare;
    }
  }

  const viewParam = params.get('view') as MainStageViewMode | null;
  if (viewParam && VALID_VIEWS.has(viewParam)) {
    result.activeView = viewParam;
  }

  const splitParam = params.get('split');
  if (splitParam && CANONICAL_SPLITS.some((s) => s.id === splitParam)) {
    result.activeSplitId = splitParam;
  }

  const ageParam = params.get('age');
  const parsedAge = ageParam !== null && ageParam.trim() !== '' ? Number(ageParam) : NaN;
  const hasValidAge = Number.isFinite(parsedAge) && parsedAge >= 0 && parsedAge <= MAX_AGE_MA;

  const periodParam = params.get('period') as GeologicalPeriodFilter | null;
  const hasValidPeriod = Boolean(periodParam && VALID_PERIODS.has(periodParam));

  if (hasValidAge) {
    result.scrubbedAgeMa =
      parsedAge < 10 ? Number(parsedAge.toFixed(2)) : Number(parsedAge.toFixed(1));
  } else if (resolvedNode) {
    result.scrubbedAgeMa = getRepresentativeAgeMa(resolvedNode);
  }

  if (hasValidPeriod && periodParam) {
    result.periodFilter = periodParam;
  } else if (hasValidAge && result.scrubbedAgeMa !== undefined) {
    result.periodFilter = ageMaToGeologicalPeriod(result.scrubbedAgeMa);
  } else if (resolvedNode) {
    result.periodFilter = getCladeGeologicalPeriod(resolvedNode);
  }

  return result;
}

export function formatExplorerUrlSearch(state: DeepLinkState): string {
  const params = new URLSearchParams();
  params.set('taxon', state.selectedCladeId);
  if (state.activeView !== 'zoom') {
    params.set('view', state.activeView);
  }
  params.set('age', String(state.scrubbedAgeMa));
  if (state.periodFilter === 'all') {
    params.set('period', 'all');
  }
  if (state.activeView === 'splits' && state.activeSplitId !== 'split_amniota') {
    params.set('split', state.activeSplitId);
  }
  if (state.compareCladeId && state.compareCladeId !== 'species_falco_peregrinus') {
    params.set('compare', state.compareCladeId);
  }
  return `?${params.toString()}`;
}
