import { CANONICAL_CLADES, CANONICAL_SPLITS } from '../data/canonicalSplits.ts';
import { VERNACULAR_SYNONYM_MAP } from '../services/scientificApiClient.ts';
import type {
  ExplorerState,
  GeologicalPeriodFilter,
  MainStageViewMode,
} from '../types/lineage.ts';
import {
  MAX_AGE_MA,
  PERIOD_BOUNDS,
  ageMaToGeologicalPeriod,
  getCladeGeologicalPeriod,
  getRepresentativeAgeMa,
} from './geochronology.ts';
import { type CladeRegistry, matchesSearchQuery } from './phylogeny.ts';

/**
 * Pure URL query-parameter parser and serializer for deep-linking and browser
 * Back/Forward navigation (`popstate`). Free of DOM and `window` access.
 */

export type DeepLinkState = Pick<
  ExplorerState,
  | 'selectedCladeId'
  | 'activeView'
  | 'scrubbedAgeMa'
  | 'periodFilter'
  | 'activeSplitId'
  | 'compareCladeId'
>;

const VALID_VIEWS = new Set<MainStageViewMode>(['zoom', 'windows', 'splits']);
const VALID_PERIODS = new Set<GeologicalPeriodFilter>(
  Object.keys(PERIOD_BOUNDS) as GeologicalPeriodFilter[],
);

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
  let resolvedNode = undefined;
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
