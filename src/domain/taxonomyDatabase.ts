import { FEATURED_TAXON_IDS, SEED_TAXA } from '../data/seedTaxa/index.ts';
import type {
  AbsorptionReport,
  AncestryStep,
  DomainId,
  ExtinctionInferenceInput,
  MrcaComparisonResult,
  TaxonEnrichmentMetadata,
  TaxonMediaAttribution,
  TaxonNode,
  TaxonRankId,
  TaxonStratigraphy,
  TaxonomyDatabaseContract,
} from './contracts.ts';
import {
  buildExtinctionInferenceIndex,
  inferIsExtinctFromIndex,
  isInvalidOrNonCladisticTaxonName,
  isPlaceholderImageUrl,
  normalizeTaxonExtinctionWithIndex,
  normalizeWikimediaImageUrl,
  SCIENTIFIC_SYNONYMS,
} from './extinctionInference.ts';
import { ageMaToGeologicalPeriod, type ConcretePeriod } from './geochronology.ts';

export interface DomainMeta {
  readonly id: DomainId;
  readonly displayName: string;
  readonly iconName: string;
  readonly themeColor: string;
  readonly cssVar: string;
}

export const DOMAIN_META: Readonly<Record<DomainId, DomainMeta>> = {
  ANIMAL: {
    id: 'ANIMAL',
    displayName: 'Animal',
    iconName: 'Pets',
    themeColor: '#3B82F6',
    cssVar: '--domain-animal',
  },
  PLANT: {
    id: 'PLANT',
    displayName: 'Plant',
    iconName: 'Spa',
    themeColor: '#10B981',
    cssVar: '--domain-plant',
  },
  FUNGI: {
    id: 'FUNGI',
    displayName: 'Fungus',
    iconName: 'Grain',
    themeColor: '#A855F7',
    cssVar: '--domain-fungi',
  },
  BACTERIA: {
    id: 'BACTERIA',
    displayName: 'Bacteria',
    iconName: 'Coronavirus',
    themeColor: '#EC4899',
    cssVar: '--domain-bacteria',
  },
  ARCHAEA: {
    id: 'ARCHAEA',
    displayName: 'Archaea',
    iconName: 'BlurOn',
    themeColor: '#F59E0B',
    cssVar: '--domain-archaea',
  },
  PROTIST: {
    id: 'PROTIST',
    displayName: 'Protist',
    iconName: 'BugReport',
    themeColor: '#14B8A6',
    cssVar: '--domain-protist',
  },
  ROOT: {
    id: 'ROOT',
    displayName: 'Root / LUCA',
    iconName: 'Hub',
    themeColor: '#6366F1',
    cssVar: '--domain-root',
  },
};

export const NON_ROOT_DOMAINS: readonly DomainId[] = [
  'ANIMAL',
  'PLANT',
  'FUNGI',
  'BACTERIA',
  'ARCHAEA',
  'PROTIST',
];

export interface TaxonRankMeta {
  readonly id: TaxonRankId;
  readonly label: string;
  readonly level: number;
}

export const TAXON_RANK_META: Readonly<Record<TaxonRankId, TaxonRankMeta>> = {
  root: { id: 'root', label: 'Root', level: 0 },
  domain: { id: 'domain', label: 'Domain', level: 1 },
  supergroup: { id: 'supergroup', label: 'Supergroup', level: 2 },
  kingdom: { id: 'kingdom', label: 'Kingdom', level: 3 },
  phylum: { id: 'phylum', label: 'Phylum', level: 4 },
  superphylum: { id: 'superphylum', label: 'Superphylum', level: 4 },
  subphylum: { id: 'subphylum', label: 'Subphylum', level: 5 },
  superclass: { id: 'superclass', label: 'Superclass', level: 5 },
  clade: { id: 'clade', label: 'Clade', level: 5 },
  class: { id: 'class', label: 'Class', level: 6 },
  superdivision: { id: 'superdivision', label: 'Superdivision', level: 6 },
  subclass: { id: 'subclass', label: 'Subclass', level: 7 },
  infraclass: { id: 'infraclass', label: 'Infraclass', level: 7 },
  magnorder: { id: 'magnorder', label: 'Magnorder', level: 7 },
  superorder: { id: 'superorder', label: 'Superorder', level: 8 },
  order: { id: 'order', label: 'Order', level: 8 },
  suborder: { id: 'suborder', label: 'Suborder', level: 9 },
  infraorder: { id: 'infraorder', label: 'Infraorder', level: 9 },
  parvorder: { id: 'parvorder', label: 'Parvorder', level: 9 },
  superfamily: { id: 'superfamily', label: 'Superfamily', level: 10 },
  family: { id: 'family', label: 'Family', level: 10 },
  subfamily: { id: 'subfamily', label: 'Subfamily', level: 11 },
  tribe: { id: 'tribe', label: 'Tribe', level: 11 },
  genus: { id: 'genus', label: 'Genus', level: 12 },
  species: { id: 'species', label: 'Species', level: 13 },
  subspecies: { id: 'subspecies', label: 'Subspecies', level: 14 },
};

export function getDomainMeta(domain: DomainId): DomainMeta {
  return DOMAIN_META[domain];
}

export function getRankLabel(rank: TaxonRankId): string {
  return TAXON_RANK_META[rank].label;
}

export function getRankLevel(rank: TaxonRankId): number {
  return TAXON_RANK_META[rank].level;
}

const GENERIC_TAXONOMIC_DESCRIPTION_RE =
  /^(?:(?:a|an|the)\s+)?(?:(?:extinct|living|extant|fossil|prehistoric|monotypic|basal|early|late|enigmatic|putative|dubious|proposed|candidate|unranked|informal|crown|stem)\s+)*(?:species|subspecies|genus|subgenus|nothospecies|nothogenus|section|series|tribe|subtribe|subfamily|family|superfamily|parvorder|infraorder|suborder|order|superorder|magnorder|infraclass|subclass|class|superclass|subphylum|phylum|superphylum|infrakingdom|subkingdom|kingdom|domain|superkingdom|clade|grade|group|lineage|taxon|taxa|assemblage|member|members)\s+(?:of|in|within|belonging\s+to)\b/i;

const SYNTHETIC_PLACEHOLDER_COMMON_NAME_RE =
  /\((?:gbif resolved|pbdb live)\)$|^(?:taxon|root|domain|kingdom|phylum|subphylum|superclass|class|clade|superorder|order|suborder|infraorder|superfamily|family|subfamily|tribe|genus|species|subspecies)\s*\([^)]+\)$/i;

export function isGenericTaxonomicDescription(
  value: string | null | undefined,
): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  return (
    GENERIC_TAXONOMIC_DESCRIPTION_RE.test(trimmed) ||
    SYNTHETIC_PLACEHOLDER_COMMON_NAME_RE.test(trimmed)
  );
}

export function sanitizeVernacularCommonName(
  commonName: string | null | undefined,
): string | null {
  if (!commonName) return null;
  const trimmed = commonName.trim();
  if (trimmed.length === 0 || isGenericTaxonomicDescription(trimmed)) {
    return null;
  }
  return trimmed;
}

export function getTaxonDisplayName(taxon: TaxonNode): string {
  const cleanCommon = sanitizeVernacularCommonName(taxon.commonName);
  return cleanCommon &&
    cleanCommon.toLowerCase() !== taxon.scientificName.trim().toLowerCase()
    ? `${taxon.scientificName} (${cleanCommon})`
    : taxon.scientificName;
}

export function getTaxonShortName(taxon: TaxonNode): string {
  const cleanCommon = sanitizeVernacularCommonName(taxon.commonName);
  return cleanCommon ?? taxon.scientificName;
}

export function getTaxonExtinctionSummary(taxon: TaxonNode): string {
  if (!taxon.isExtinct) {
    return 'Extant (Living)';
  }
  return taxon.extinctionTime && taxon.extinctionTime.trim().length > 0
    ? `Extinct • ${taxon.extinctionTime}`
    : 'Extinct';
}

export const MAX_ABSORBED_TAXA_CACHE = 200;

export interface SerializedTaxonomyCache {
  readonly version: 1;
  readonly taxa: readonly TaxonNode[];
  readonly queries: Readonly<Record<string, readonly string[]>>;
  readonly dynamicChildren: Readonly<Record<string, readonly string[]>>;
}

export interface TaxonomyDatabaseInstance extends TaxonomyDatabaseContract {
  getSeedTaxonCount(): number;
  getAbsorbedCount(): number;
  getAbsorptionReport(newlyAdded?: number, updated?: number): AbsorptionReport;
  registerDynamicTaxon(taxon: TaxonNode): void;
  filterByDomain(domain: DomainId | null): readonly TaxonNode[];
  filterByExtinction(isExtinct: boolean): readonly TaxonNode[];
  getTaxaRecord(): Readonly<Record<string, TaxonNode>>;
  exportAbsorbedCache(maxEntries?: number): SerializedTaxonomyCache;
  hydrateAbsorbedCache(snapshot: SerializedTaxonomyCache | null | undefined): number;
}

const SEED_REBUILD_THRESHOLD = 5;

const GENERIC_BRIDGE_NODE_IDS: ReadonlySet<string> = new Set<string>([
  'luca',
  'cellular-organisms',
  'eukaryota',
  'amorphea',
  'opisthokonta',
  'holozoa',
  'metazoa',
  'bilateria',
  'deuterostomia',
  'chordata',
  'vertebrata',
  'gnathostomata',
  'osteichthyes',
  'sarcopterygii',
  'tetrapodomorpha',
  'tetrapoda',
  'amniota',
  'synapsida',
  'therapsida',
  'cynodontia',
  'mammalia',
  'theria',
  'eutheria',
  'placentalia',
  'boreoeutheria',
  'laurasiatheria',
  'afrotheria',
  'euarchontoglires',
  'protostomia',
  'ecdysozoa',
]);

function isGenericBridgeNode(id: string): boolean {
  return GENERIC_BRIDGE_NODE_IDS.has(id);
}

function rankSpecificityScore(rank: TaxonRankId): number {
  switch (rank) {
    case 'root':
      return 0;
    case 'domain':
      return 1;
    case 'supergroup':
      return 2;
    case 'kingdom':
      return 3;
    case 'superphylum':
    case 'superdivision':
      return 4;
    case 'phylum':
      return 5;
    case 'subphylum':
      return 6;
    case 'superclass':
      return 7;
    case 'class':
      return 8;
    case 'subclass':
      return 9;
    case 'infraclass':
      return 10;
    case 'magnorder':
      return 11;
    case 'superorder':
      return 12;
    case 'order':
      return 13;
    case 'suborder':
      return 14;
    case 'infraorder':
      return 15;
    case 'parvorder':
      return 16;
    case 'superfamily':
      return 17;
    case 'family':
      return 18;
    case 'subfamily':
      return 19;
    case 'tribe':
      return 20;
    case 'genus':
      return 21;
    case 'species':
      return 22;
    case 'subspecies':
      return 23;
    case 'clade':
    default:
      return 10;
  }
}

export function isPlaceholderDescription(desc: string): boolean {
  const lower = desc.trim().toLowerCase();
  return (
    lower.length === 0 ||
    lower.startsWith('online biodiversity record') ||
    lower.startsWith('online record from gbif') ||
    lower.startsWith('descendant lineage of') ||
    lower.startsWith('daughter lineage of') ||
    lower.startsWith('extinct daughter lineage of') ||
    lower.startsWith('sibling lineage of') ||
    lower.startsWith('sister taxon of the same parent clade') ||
    lower.startsWith('extinct sister taxon of the same parent clade') ||
    lower.startsWith('ancestral clade in the lineage') ||
    /^ancestral\s+.+\s+clade\s+uniting\b/.test(lower)
  );
}

export function isPlaceholderSynapomorphy(syn: string): boolean {
  const lower = syn.trim().toLowerCase();
  return (
    lower.length === 0 ||
    lower.startsWith('taxonomic lineage from global') ||
    lower.startsWith('biological classification from global') ||
    lower.startsWith('descendant sub-clade of') ||
    lower.startsWith('fossil descendant sub-clade of') ||
    lower.startsWith('sibling lineage sharing') ||
    lower.startsWith('fossil sibling lineage sharing')
  );
}

function isGenericGeologicalPeriod(val: string): boolean {
  const lower = val.trim().toLowerCase();
  return (
    lower.length === 0 ||
    lower === 'prehistoric' ||
    lower === 'prehistoric / deep time' ||
    lower === 'prehistoric to holocene' ||
    lower === 'holocene' ||
    lower === 'holocene (present)'
  );
}

function isGenericTemporalRange(val: string): boolean {
  const lower = val.trim().toLowerCase();
  return (
    lower.length === 0 ||
    lower === 'fossil record' ||
    lower === 'extant' ||
    lower === 'extant (living)'
  );
}

function formatConcretePeriodLabel(period: ConcretePeriod): string {
  switch (period) {
    case 'Ordovician-Silurian':
      return 'Ordovician–Silurian';
    case 'Paleogene-Neogene':
      return 'Paleogene–Neogene';
    case 'Quaternary-Modern':
      return 'Quaternary';
    default:
      return period;
  }
}

export function getTaxonCardSnippet(taxon: TaxonNode, subCladeCount = 0): string {
  if (!isPlaceholderSynapomorphy(taxon.synapomorphy)) {
    return taxon.synapomorphy.trim();
  }

  if (!isPlaceholderDescription(taxon.description)) {
    const desc = taxon.description.trim();
    const cleanCommon = sanitizeVernacularCommonName(taxon.commonName);
    const names = [escapeRegex(taxon.scientificName.trim())];
    if (cleanCommon) {
      names.push(escapeRegex(cleanCommon));
    }
    const leadRe = new RegExp(
      `^(?:the\\s+)?(?:${names.join('|')})(?:\\s*\\([^)]{1,65}\\))?\\s+(?:is|are|was|were)\\s+(?:an?\\s+)?`,
      'i',
    );
    const stripped = desc.replace(leadRe, '').trim();
    if (stripped.length >= 16 && stripped !== desc) {
      return stripped.charAt(0).toUpperCase() + stripped.slice(1);
    }
    return desc;
  }

  let periodLabel = !isGenericGeologicalPeriod(taxon.geologicalPeriod)
    ? taxon.geologicalPeriod.trim()
    : '';
  const temporalSource = `${taxon.temporalRange} ${taxon.extinctionTime ?? ''}`;
  const rangeMatch = temporalSource.match(/(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*Ma/i);
  const singleMatch = !rangeMatch ? temporalSource.match(/(\d+(?:\.\d+)?)\s*Ma/i) : null;

  if (!periodLabel && rangeMatch) {
    const earlyMa = Number.parseFloat(rangeMatch[1]!);
    const lateMa = Number.parseFloat(rangeMatch[2]!);
    if (Number.isFinite(earlyMa) && Number.isFinite(lateMa)) {
      const earlyP = formatConcretePeriodLabel(ageMaToGeologicalPeriod(earlyMa));
      const lateP = formatConcretePeriodLabel(ageMaToGeologicalPeriod(lateMa));
      periodLabel = earlyP !== lateP && lateMa > 0 ? `${earlyP}–${lateP}` : earlyP;
    }
  } else if (!periodLabel && singleMatch) {
    const ageMa = Number.parseFloat(singleMatch[1]!);
    if (Number.isFinite(ageMa)) {
      periodLabel = formatConcretePeriodLabel(ageMaToGeologicalPeriod(ageMa));
    }
  }

  let rangeLabel = !isGenericTemporalRange(taxon.temporalRange)
    ? taxon.temporalRange.trim()
    : '';
  if (!rangeLabel && taxon.extinctionTime) {
    const extMaMatch = taxon.extinctionTime.match(/~?\d+(?:\.\d+)?\s*Ma/i);
    if (extMaMatch) {
      rangeLabel = extMaMatch[0].startsWith('~') ? extMaMatch[0] : `~${extMaMatch[0]}`;
    }
  }

  const rawLoc = taxon.fossilOrDiscoveryLocation?.trim() ?? '';
  const rawHabitat = taxon.habitat.trim();
  const habitatLower = rawHabitat.toLowerCase();
  const isGenericHabitat =
    habitatLower.length === 0 ||
    habitatLower === 'global' ||
    habitatLower === 'global biosphere' ||
    habitatLower === 'worldwide' ||
    habitatLower === 'prehistoric environment';
  const locationOrHabitat = rawLoc || (!isGenericHabitat ? rawHabitat : '');

  const parts: string[] = [];
  if (periodLabel) parts.push(periodLabel);
  if (
    rangeLabel &&
    (!periodLabel || !rangeLabel.toLowerCase().includes(periodLabel.toLowerCase()))
  ) {
    parts.push(rangeLabel);
  }
  if (locationOrHabitat) parts.push(locationOrHabitat);
  if (subCladeCount > 0) parts.push(`${subCladeCount} sub-lineages`);

  if (parts.length > 0) {
    return parts.join(' • ');
  }

  if (subCladeCount > 0) {
    return `${getRankLabel(taxon.rank)} clade • ${subCladeCount} sub-lineages`;
  }
  if (taxon.isExtinct) {
    return `Extinct ${getRankLabel(taxon.rank).toLowerCase()} • Fossil record`;
  }
  return `Extant ${getRankLabel(taxon.rank).toLowerCase()} lineage`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function removeTrailingS(query: string): string {
  if (query.endsWith('s') && query.length > 1) {
    return query.slice(0, -1);
  }
  return query;
}

function dedupeStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const val of values) {
    if (!seen.has(val)) {
      seen.add(val);
      result.push(val);
    }
  }
  return result;
}

function areStringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function areMediaEqual(
  a: TaxonMediaAttribution | undefined,
  b: TaxonMediaAttribution | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.imageUrl === b.imageUrl &&
    a.source === b.source &&
    a.license === b.license &&
    a.attribution === b.attribution &&
    a.sourcePageUrl === b.sourcePageUrl &&
    a.isSilhouette === b.isSilhouette &&
    a.objectPosition === b.objectPosition &&
    a.heroObjectPosition === b.heroObjectPosition
  );
}

function areOptionalStringArraysEqual(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return areStringArraysEqual(a, b);
}

function areStratigraphiesEqual(
  a: TaxonStratigraphy | undefined,
  b: TaxonStratigraphy | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.era === b.era &&
    a.period === b.period &&
    a.epoch === b.epoch &&
    a.stage === b.stage &&
    a.earlyAgeMa === b.earlyAgeMa &&
    a.lateAgeMa === b.lateAgeMa &&
    a.icsColorHex === b.icsColorHex
  );
}

function areEnrichmentsEqual(
  a: TaxonEnrichmentMetadata | undefined,
  b: TaxonEnrichmentMetadata | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.wikiExtract === b.wikiExtract &&
    a.wikiShortDescription === b.wikiShortDescription &&
    a.wikipediaUrl === b.wikipediaUrl &&
    a.inatId === b.inatId &&
    a.inatObservationCount === b.inatObservationCount &&
    a.gbifKey === b.gbifKey &&
    a.gbifDescendantCount === b.gbifDescendantCount &&
    areOptionalStringArraysEqual(a.gbifThreatStatuses, b.gbifThreatStatuses) &&
    areOptionalStringArraysEqual(a.gbifHabitats, b.gbifHabitats) &&
    a.pbdbOccurrenceCount === b.pbdbOccurrenceCount &&
    a.pbdbChildTaxaCount === b.pbdbChildTaxaCount &&
    a.pbdbEarlyInterval === b.pbdbEarlyInterval &&
    a.pbdbLateInterval === b.pbdbLateInterval
  );
}

function sanitizePositiveFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function sanitizeNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function sanitizeNonEmptyStringArray(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const cleaned: string[] = [];
  for (const item of value) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0 && !cleaned.includes(trimmed)) {
        cleaned.push(trimmed);
      }
    }
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeTaxonEnrichment(raw: unknown): TaxonEnrichmentMetadata | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const rec = raw as Record<string, unknown>;
  const wikiExtract = sanitizeNonEmptyString(rec['wikiExtract']);
  const wikiShortDescription = sanitizeNonEmptyString(rec['wikiShortDescription']);
  const rawWikiUrl = sanitizeNonEmptyString(rec['wikipediaUrl']);
  const wikipediaUrl =
    rawWikiUrl && rawWikiUrl.startsWith('https://en.wikipedia.org/')
      ? rawWikiUrl
      : undefined;
  const inatId = sanitizePositiveFiniteNumber(rec['inatId']);
  const inatObservationCount = sanitizePositiveFiniteNumber(rec['inatObservationCount']);
  const gbifKey = sanitizePositiveFiniteNumber(rec['gbifKey']);
  const gbifDescendantCount = sanitizePositiveFiniteNumber(rec['gbifDescendantCount']);
  const gbifThreatStatuses = sanitizeNonEmptyStringArray(rec['gbifThreatStatuses']);
  const gbifHabitats = sanitizeNonEmptyStringArray(rec['gbifHabitats']);
  const pbdbOccurrenceCount = sanitizePositiveFiniteNumber(rec['pbdbOccurrenceCount']);
  const pbdbChildTaxaCount = sanitizePositiveFiniteNumber(rec['pbdbChildTaxaCount']);
  const pbdbEarlyInterval = sanitizeNonEmptyString(rec['pbdbEarlyInterval']);
  const pbdbLateInterval = sanitizeNonEmptyString(rec['pbdbLateInterval']);

  const merged: TaxonEnrichmentMetadata = {
    ...(wikiExtract !== undefined ? { wikiExtract } : {}),
    ...(wikiShortDescription !== undefined ? { wikiShortDescription } : {}),
    ...(wikipediaUrl !== undefined ? { wikipediaUrl } : {}),
    ...(inatId !== undefined ? { inatId } : {}),
    ...(inatObservationCount !== undefined ? { inatObservationCount } : {}),
    ...(gbifKey !== undefined ? { gbifKey } : {}),
    ...(gbifDescendantCount !== undefined ? { gbifDescendantCount } : {}),
    ...(gbifThreatStatuses !== undefined ? { gbifThreatStatuses } : {}),
    ...(gbifHabitats !== undefined ? { gbifHabitats } : {}),
    ...(pbdbOccurrenceCount !== undefined ? { pbdbOccurrenceCount } : {}),
    ...(pbdbChildTaxaCount !== undefined ? { pbdbChildTaxaCount } : {}),
    ...(pbdbEarlyInterval !== undefined ? { pbdbEarlyInterval } : {}),
    ...(pbdbLateInterval !== undefined ? { pbdbLateInterval } : {}),
  };

  return Object.keys(merged).length > 0 ? merged : undefined;
}

function mergeTaxonEnrichment(
  existing: TaxonEnrichmentMetadata | undefined,
  incoming: TaxonEnrichmentMetadata | undefined,
): TaxonEnrichmentMetadata | undefined {
  const cleanExisting = sanitizeTaxonEnrichment(existing);
  const cleanIncoming = sanitizeTaxonEnrichment(incoming);
  if (!cleanExisting && !cleanIncoming) return undefined;
  if (!cleanExisting) return cleanIncoming;
  if (!cleanIncoming) return cleanExisting;

  const wikiExtract = cleanIncoming.wikiExtract ?? cleanExisting.wikiExtract;
  const wikiShortDescription =
    cleanIncoming.wikiShortDescription ?? cleanExisting.wikiShortDescription;
  const wikipediaUrl = cleanIncoming.wikipediaUrl ?? cleanExisting.wikipediaUrl;
  const inatId = cleanIncoming.inatId ?? cleanExisting.inatId;
  const inatObservationCount =
    cleanIncoming.inatObservationCount ?? cleanExisting.inatObservationCount;
  const gbifKey = cleanIncoming.gbifKey ?? cleanExisting.gbifKey;
  const gbifDescendantCount =
    cleanIncoming.gbifDescendantCount ?? cleanExisting.gbifDescendantCount;
  const gbifThreatStatuses =
    cleanIncoming.gbifThreatStatuses ?? cleanExisting.gbifThreatStatuses;
  const gbifHabitats = cleanIncoming.gbifHabitats ?? cleanExisting.gbifHabitats;
  const pbdbOccurrenceCount =
    cleanIncoming.pbdbOccurrenceCount ?? cleanExisting.pbdbOccurrenceCount;
  const pbdbChildTaxaCount =
    cleanIncoming.pbdbChildTaxaCount ?? cleanExisting.pbdbChildTaxaCount;
  const pbdbEarlyInterval =
    cleanIncoming.pbdbEarlyInterval ?? cleanExisting.pbdbEarlyInterval;
  const pbdbLateInterval =
    cleanIncoming.pbdbLateInterval ?? cleanExisting.pbdbLateInterval;

  return {
    ...(wikiExtract !== undefined ? { wikiExtract } : {}),
    ...(wikiShortDescription !== undefined ? { wikiShortDescription } : {}),
    ...(wikipediaUrl !== undefined ? { wikipediaUrl } : {}),
    ...(inatId !== undefined ? { inatId } : {}),
    ...(inatObservationCount !== undefined ? { inatObservationCount } : {}),
    ...(gbifKey !== undefined ? { gbifKey } : {}),
    ...(gbifDescendantCount !== undefined ? { gbifDescendantCount } : {}),
    ...(gbifThreatStatuses !== undefined ? { gbifThreatStatuses } : {}),
    ...(gbifHabitats !== undefined ? { gbifHabitats } : {}),
    ...(pbdbOccurrenceCount !== undefined ? { pbdbOccurrenceCount } : {}),
    ...(pbdbChildTaxaCount !== undefined ? { pbdbChildTaxaCount } : {}),
    ...(pbdbEarlyInterval !== undefined ? { pbdbEarlyInterval } : {}),
    ...(pbdbLateInterval !== undefined ? { pbdbLateInterval } : {}),
  };
}

function areTaxonNodesEqual(a: TaxonNode, b: TaxonNode): boolean {
  if (a === b) return true;
  return (
    a.id === b.id &&
    a.scientificName === b.scientificName &&
    a.commonName === b.commonName &&
    a.domain === b.domain &&
    a.rank === b.rank &&
    a.isExtinct === b.isExtinct &&
    a.extinctionTime === b.extinctionTime &&
    a.temporalRange === b.temporalRange &&
    a.geologicalPeriod === b.geologicalPeriod &&
    a.synapomorphy === b.synapomorphy &&
    a.description === b.description &&
    a.habitat === b.habitat &&
    a.dietOrMetabolism === b.dietOrMetabolism &&
    a.imageUrl === b.imageUrl &&
    areMediaEqual(a.media, b.media) &&
    a.parentId === b.parentId &&
    areStringArraysEqual(a.childrenIds, b.childrenIds) &&
    areStringArraysEqual(a.ancestorPathIds, b.ancestorPathIds) &&
    a.fossilOrDiscoveryLocation === b.fossilOrDiscoveryLocation &&
    areStratigraphiesEqual(a.stratigraphy, b.stratigraphy) &&
    a.pbdbTaxonNo === b.pbdbTaxonNo &&
    a.ottId === b.ottId &&
    areEnrichmentsEqual(a.enrichment, b.enrichment)
  );
}

function computeMatchTier(
  taxon: TaxonNode,
  q: string,
  qStem: string,
  qPlural: string,
  wordRegex: RegExp,
): number {
  const sci = taxon.scientificName.trim().toLowerCase();
  const com = (taxon.commonName ?? '').trim().toLowerCase();
  const comClean = com.replace(/[()]/g, '').trim();

  // Tier 0: Exact match on scientific or common name (singular or plural)
  if (
    sci === q ||
    com === q ||
    sci === qStem ||
    com === qStem ||
    com === qPlural ||
    sci === qPlural ||
    comClean === q ||
    comClean === qStem ||
    comClean === qPlural
  ) {
    return 0;
  }

  const comWords = comClean.split(/[\s,\-/]+/).filter(Boolean);
  const lastWord = comWords[comWords.length - 1] ?? '';
  const sciWords = sci.split(/\s+/).filter(Boolean);

  // Tier 1: Head-noun match at end of common name or leading genus/clade name
  if (
    lastWord === q ||
    lastWord === qStem ||
    lastWord === qPlural ||
    sciWords[0] === q ||
    sciWords[0] === qStem
  ) {
    return 1;
  }

  // Tier 1.5: Exact non-leading species/subspecies epithet match (ranks below leading genus)
  if (sciWords.slice(1).some((word) => word === q || word === qStem)) {
    return 1.5;
  }

  // Tier 2: Whole-word match anywhere in common or scientific name
  if (wordRegex.test(com) || wordRegex.test(sci)) {
    return 2;
  }

  // Tier 3: Prefix match on scientific name or any word in common name
  if (
    sci.startsWith(q) ||
    com.startsWith(q) ||
    comWords.some((word) => word.startsWith(q))
  ) {
    return 3;
  }

  // Tier 4: Substring match in scientific or common name
  if (sci.includes(qStem) || com.includes(qStem)) {
    return 4;
  }

  return 5;
}

function rankGroupScore(rank: TaxonRankId): number {
  switch (rank) {
    case 'suborder':
    case 'order':
      return 0;
    case 'genus':
      return 1;
    case 'species':
      return 2;
    case 'family':
    case 'superfamily':
      return 3;
    case 'subspecies':
      return 4;
    default:
      return 5;
  }
}

function compareLex(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function createTaxonomyDatabase(
  initialSeedTaxa: readonly TaxonNode[] = SEED_TAXA,
): TaxonomyDatabaseInstance {
  const seedList = [...initialSeedTaxa];
  const seedTaxa = new Map<string, TaxonNode>();
  const seedScientificNames = new Set<string>();
  for (const seed of seedList) {
    seedTaxa.set(seed.id, seed);
    const normSci = seed.scientificName.trim().toLowerCase();
    if (normSci) {
      seedScientificNames.add(normSci);
    }
  }

  const extinctionIndex = buildExtinctionInferenceIndex(seedList);

  const absorbedTaxa = new Map<string, TaxonNode>();
  const idAliases = new Map<string, string>();
  const dynamicChildrenByParentId = new Map<string, Set<string>>();
  const queryCacheIndex = new Map<string, Set<string>>();
  const newlyDiscoveredInSession = new Set<string>();

  function resolveCanonicalId(id: string): string {
    const aliased = idAliases.get(id);
    if (aliased !== undefined) return aliased;
    return id;
  }

  function resolveRawNode(id: string): TaxonNode | null {
    const canon = resolveCanonicalId(id);
    return absorbedTaxa.get(canon) ?? seedTaxa.get(canon) ?? null;
  }

  function touchAbsorbedLru(id: string): void {
    if (seedTaxa.has(id)) return;
    const existing = absorbedTaxa.get(id);
    if (existing !== undefined) {
      absorbedTaxa.delete(id);
      absorbedTaxa.set(id, existing);
    }
  }

  function setAbsorbedEntry(id: string, node: TaxonNode): void {
    if (absorbedTaxa.has(id) && !seedTaxa.has(id)) {
      absorbedTaxa.delete(id);
    }
    absorbedTaxa.set(id, node);
  }

  function removeAbsorbedReferences(evictId: string): void {
    newlyDiscoveredInSession.delete(evictId);
    dynamicChildrenByParentId.delete(evictId);

    for (const [parentId, childSet] of dynamicChildrenByParentId.entries()) {
      if (childSet.delete(evictId) && childSet.size === 0) {
        dynamicChildrenByParentId.delete(parentId);
      }
    }

    for (const [q, idSet] of queryCacheIndex.entries()) {
      if (idSet.delete(evictId) && idSet.size === 0) {
        queryCacheIndex.delete(q);
      }
    }

    for (const [aliasKey, targetId] of idAliases.entries()) {
      if (targetId === evictId || aliasKey === evictId) {
        idAliases.delete(aliasKey);
      }
    }
  }

  function enforceAbsorbedCacheLimit(maxEntries: number = MAX_ABSORBED_TAXA_CACHE): void {
    const limit = Math.max(0, Math.floor(maxEntries));
    let unseededCount = 0;
    for (const key of absorbedTaxa.keys()) {
      if (!seedTaxa.has(key)) {
        unseededCount++;
      }
    }

    while (unseededCount > limit) {
      let oldestUnseededId: string | null = null;
      for (const key of absorbedTaxa.keys()) {
        if (!seedTaxa.has(key)) {
          oldestUnseededId = key;
          break;
        }
      }
      if (oldestUnseededId === null) break;
      absorbedTaxa.delete(oldestUnseededId);
      removeAbsorbedReferences(oldestUnseededId);
      unseededCount--;
    }
  }

  function findSeedByScientificName(scientificName: string): TaxonNode | null {
    const norm = scientificName.trim().toLowerCase();
    if (!norm) return null;
    const synId = SCIENTIFIC_SYNONYMS[norm];
    if (synId) {
      const synSeed = seedTaxa.get(synId);
      if (synSeed) return synSeed;
    }
    return extinctionIndex.seedByScientificName.get(norm) ?? null;
  }

  function findTaxonByScientificName(scientificName: string): TaxonNode | null {
    const norm = scientificName.trim().toLowerCase();
    if (!norm) return null;
    const seed = findSeedByScientificName(norm);
    if (seed) {
      return absorbedTaxa.get(seed.id) ?? seed;
    }
    for (const node of absorbedTaxa.values()) {
      if (node.scientificName.trim().toLowerCase() === norm) {
        touchAbsorbedLru(node.id);
        return normalizeTaxonExtinction(node);
      }
    }
    return null;
  }

  function inferIsExtinct(input: ExtinctionInferenceInput): boolean {
    return inferIsExtinctFromIndex(
      {
        ...input,
        parentId: input.parentId ? resolveCanonicalId(input.parentId) : input.parentId,
        ancestorPathIds: input.ancestorPathIds?.map(resolveCanonicalId),
      },
      extinctionIndex,
      resolveRawNode,
    );
  }

  function normalizeTaxonExtinction(
    taxon: TaxonNode,
    hierarchyNames?: readonly string[],
  ): TaxonNode {
    const normalizedInput: TaxonNode =
      taxon.parentId || taxon.ancestorPathIds.length > 0
        ? {
            ...taxon,
            parentId: taxon.parentId ? resolveCanonicalId(taxon.parentId) : null,
            ancestorPathIds: taxon.ancestorPathIds.map(resolveCanonicalId),
          }
        : taxon;

    const result = normalizeTaxonExtinctionWithIndex(
      normalizedInput,
      extinctionIndex,
      resolveRawNode,
      hierarchyNames,
    );

    if (
      result.isExtinct === taxon.isExtinct &&
      result.extinctionTime === taxon.extinctionTime &&
      result.temporalRange === taxon.temporalRange &&
      result.geologicalPeriod === taxon.geologicalPeriod
    ) {
      return taxon;
    }

    return {
      ...taxon,
      isExtinct: result.isExtinct,
      extinctionTime: result.extinctionTime,
      temporalRange: result.temporalRange,
      geologicalPeriod: result.geologicalPeriod,
    };
  }

  function getTaxonById(id: string): TaxonNode | null {
    const directAbsorbed = absorbedTaxa.get(id);
    if (directAbsorbed) {
      touchAbsorbedLru(id);
      return normalizeTaxonExtinction(directAbsorbed);
    }
    const directSeed = seedTaxa.get(id);
    if (directSeed) {
      return directSeed;
    }
    const canonical = idAliases.get(id);
    if (!canonical) return null;
    const aliasedAbsorbed = absorbedTaxa.get(canonical);
    if (aliasedAbsorbed) {
      touchAbsorbedLru(canonical);
      return normalizeTaxonExtinction(aliasedAbsorbed);
    }
    return seedTaxa.get(canonical) ?? null;
  }

  function isMoreSpecificParent(
    candidateParentId: string,
    currentParentId: string | null,
    taxonRank: TaxonRankId,
  ): boolean {
    if (currentParentId === null) return true;
    if (isGenericBridgeNode(currentParentId) && !isGenericBridgeNode(candidateParentId)) {
      return true;
    }
    const candidateNode = getTaxonById(candidateParentId);
    if (!candidateNode) return false;
    const currentNode = getTaxonById(currentParentId);
    if (!currentNode) return true;
    const candScore = rankSpecificityScore(candidateNode.rank);
    const currScore = rankSpecificityScore(currentNode.rank);
    const selfScore = rankSpecificityScore(taxonRank);
    return candScore > currScore && candScore < selfScore;
  }

  function normalizeExtinctionAcrossCache(): boolean {
    let anyChanged = false;

    // Pass 1: Normalize each absorbed taxon directly
    for (const [id, node] of [...absorbedTaxa.entries()]) {
      const normalized = normalizeTaxonExtinction(node);
      if (!areTaxonNodesEqual(normalized, node)) {
        absorbedTaxa.set(id, normalized);
        anyChanged = true;
      }
    }

    // Pass 2: Upward propagation from extinct children to unseeded genus/family/subfamily (to fixed point)
    const maxPass2Iterations = absorbedTaxa.size + 1;
    let pass2Iteration = 0;
    let pass2Changed = true;
    while (pass2Changed && pass2Iteration < maxPass2Iterations) {
      pass2Changed = false;
      pass2Iteration++;
      for (const [id, node] of [...absorbedTaxa.entries()]) {
        if (node.isExtinct || seedTaxa.has(id)) continue;
        if (node.rank === 'genus' || node.rank === 'family' || node.rank === 'subfamily') {
          const dynamicChildren = dynamicChildrenByParentId.get(id);
          const rawChildIds = dynamicChildren
            ? [...node.childrenIds, ...dynamicChildren]
            : [...node.childrenIds];
          const childIds = dedupeStrings(rawChildIds.map(resolveCanonicalId));
          const childNodes: TaxonNode[] = [];
          for (const cid of childIds) {
            if (cid === id) continue;
            const child = resolveRawNode(cid);
            if (child) childNodes.push(child);
          }
          if (childNodes.length > 0 && childNodes.every((c) => c.isExtinct)) {
            const upgraded = normalizeTaxonExtinction({
              ...node,
              isExtinct: true,
            });
            if (!areTaxonNodesEqual(upgraded, node)) {
              absorbedTaxa.set(id, upgraded);
              anyChanged = true;
              pass2Changed = true;
            }
          }
        }
      }
    }

    // Pass 3: Downward propagation from newly-extinct parent/ancestor (skipping LUCA)
    for (const [id, node] of [...absorbedTaxa.entries()]) {
      const normalized = normalizeTaxonExtinction(node);
      if (!areTaxonNodesEqual(normalized, node)) {
        absorbedTaxa.set(id, normalized);
        anyChanged = true;
      }
    }

    return anyChanged;
  }

  function addDynamicChild(parentId: string, childId: string): boolean {
    let set = dynamicChildrenByParentId.get(parentId);
    if (!set) {
      set = new Set<string>();
      dynamicChildrenByParentId.set(parentId, set);
    }
    const before = set.size;
    set.add(childId);
    return set.size > before;
  }

  function addQueryIndex(queryKey: string, taxonId: string): void {
    let set = queryCacheIndex.get(queryKey);
    if (!set) {
      set = new Set<string>();
      queryCacheIndex.set(queryKey, set);
    }
    set.add(taxonId);
  }

  function getAbsorptionReport(newlyAdded = 0, updated = 0): AbsorptionReport {
    const unseededNodes: TaxonNode[] = [];
    for (const node of absorbedTaxa.values()) {
      if (!seedScientificNames.has(node.scientificName.trim().toLowerCase())) {
        unseededNodes.push(node);
      }
    }
    const totalUnseeded = unseededNodes.length;
    const sampleNames = [...unseededNodes]
      .sort((a, b) => {
        const aNew = newlyDiscoveredInSession.has(a.id) ? 1 : 0;
        const bNew = newlyDiscoveredInSession.has(b.id) ? 1 : 0;
        return bNew - aNew;
      })
      .slice(0, 8)
      .map((node) =>
        node.commonName && node.commonName.trim().length > 0
          ? `${node.scientificName} (${node.commonName})`
          : node.scientificName,
      );

    return {
      newlyAbsorbedCount: newlyAdded,
      updatedCacheCount: updated,
      totalUnseededAbsorbedCount: totalUnseeded,
      recentUnseededNames: sampleNames,
      seedRebuildRecommended: totalUnseeded >= SEED_REBUILD_THRESHOLD || newlyAdded > 0,
    };
  }

  function absorbTaxa(
    taxa: readonly TaxonNode[],
    query?: string | null,
  ): AbsorptionReport {
    let newlyAdded = 0;
    let updated = 0;
    const trimmedQuery = (query ?? '').trim().toLowerCase();
    const cleanQuery = trimmedQuery.length > 0 ? trimmedQuery : null;

    // Pass 1: establish ID aliases for incoming nodes matching seed, existing absorbed, or earlier batch nodes
    const batchAliasByScientificName = new Map<string, string>();
    for (const incoming of taxa) {
      const normSci = incoming.scientificName.trim().toLowerCase();
      if (!normSci) continue;

      const matchingSeed = findSeedByScientificName(normSci);
      if (matchingSeed) {
        if (incoming.id !== matchingSeed.id) {
          idAliases.set(incoming.id, matchingSeed.id);
        }
        continue;
      }

      let existingAbsorbed = absorbedTaxa.get(incoming.id) ?? null;
      if (!existingAbsorbed) {
        for (const candidate of absorbedTaxa.values()) {
          if (candidate.scientificName.trim().toLowerCase() === normSci) {
            existingAbsorbed = candidate;
            break;
          }
        }
      }
      if (existingAbsorbed) {
        if (incoming.id !== existingAbsorbed.id) {
          idAliases.set(incoming.id, existingAbsorbed.id);
        }
        continue;
      }

      const batchCanonicalId = batchAliasByScientificName.get(normSci);
      if (batchCanonicalId !== undefined) {
        if (incoming.id !== batchCanonicalId) {
          idAliases.set(incoming.id, batchCanonicalId);
        }
      } else {
        batchAliasByScientificName.set(normSci, incoming.id);
      }
    }

    // Pass 2: merge and store nodes, normalizing parentId, childrenIds, and ancestorPathIds
    for (const incoming of taxa) {
      const normSci = incoming.scientificName.trim().toLowerCase();
      if (!normSci) continue;

      const rawNormalizedParentId = incoming.parentId
        ? resolveCanonicalId(incoming.parentId)
        : null;
      const incomingCanonicalId = resolveCanonicalId(incoming.id);
      const normalizedParentId =
        rawNormalizedParentId !== null && rawNormalizedParentId !== incomingCanonicalId
          ? rawNormalizedParentId
          : null;
      const normalizedChildrenIds = dedupeStrings(
        incoming.childrenIds.map(resolveCanonicalId),
      ).filter((cid) => cid !== incomingCanonicalId);
      const normalizedAncestorIds = dedupeStrings(
        incoming.ancestorPathIds.map(resolveCanonicalId),
      );

      // Seed node enrichment path
      const matchingSeed = findSeedByScientificName(normSci);
      if (matchingSeed) {
        if (incoming.id !== matchingSeed.id) {
          idAliases.set(incoming.id, matchingSeed.id);
        }
        for (const childId of normalizedChildrenIds) {
          if (childId !== matchingSeed.id) {
            if (addDynamicChild(matchingSeed.id, childId)) {
              updated++;
            }
          }
        }
        if (normalizedParentId && normalizedParentId !== matchingSeed.id) {
          addDynamicChild(normalizedParentId, matchingSeed.id);
        }
        if (cleanQuery) {
          addQueryIndex(cleanQuery, matchingSeed.id);
        }

        const currentSeedState = absorbedTaxa.get(matchingSeed.id) ?? matchingSeed;
        const shouldUpgradeParent =
          normalizedParentId !== null &&
          normalizedParentId !== matchingSeed.id &&
          normalizedParentId !== currentSeedState.parentId &&
          isMoreSpecificParent(
            normalizedParentId,
            currentSeedState.parentId,
            matchingSeed.rank,
          );

        const bestSeedParentId = shouldUpgradeParent
          ? normalizedParentId
          : currentSeedState.parentId;

        let bestSeedAncestors: readonly string[];
        if (
          shouldUpgradeParent &&
          normalizedParentId &&
          !currentSeedState.ancestorPathIds.includes(normalizedParentId)
        ) {
          const base = currentSeedState.ancestorPathIds.slice(0, -1);
          const oldParentId = currentSeedState.parentId;
          const idxOld = oldParentId ? normalizedAncestorIds.indexOf(oldParentId) : -1;
          const idxNew = normalizedAncestorIds.indexOf(normalizedParentId);
          if (idxOld >= 0 && idxNew > idxOld) {
            for (let k = idxOld + 1; k <= idxNew; k++) {
              const midId = normalizedAncestorIds[k];
              if (midId && midId !== matchingSeed.id && !base.includes(midId)) {
                base.push(midId);
              }
            }
          } else {
            base.push(normalizedParentId);
          }
          base.push(matchingSeed.id);
          bestSeedAncestors = dedupeStrings(base);
        } else {
          bestSeedAncestors = currentSeedState.ancestorPathIds;
        }

        const bestSeedImage =
          isPlaceholderImageUrl(currentSeedState.imageUrl) &&
          !isPlaceholderImageUrl(incoming.imageUrl)
            ? incoming.imageUrl
            : currentSeedState.imageUrl && !isPlaceholderImageUrl(currentSeedState.imageUrl)
              ? currentSeedState.imageUrl
              : null;

        const bestSeedMedia =
          currentSeedState.media && !isPlaceholderImageUrl(currentSeedState.media.imageUrl)
            ? currentSeedState.media
            : incoming.media && !isPlaceholderImageUrl(incoming.media.imageUrl)
              ? incoming.media
              : currentSeedState.media;

        const mergedSeedChildren = dedupeStrings(
          [...currentSeedState.childrenIds, ...normalizedChildrenIds]
            .map(resolveCanonicalId)
            .filter((cid) => cid !== matchingSeed.id),
        );

        const bestSeedEnrichment = mergeTaxonEnrichment(
          currentSeedState.enrichment,
          incoming.enrichment,
        );
        const bestSeedPbdbTaxonNo = currentSeedState.pbdbTaxonNo ?? incoming.pbdbTaxonNo;
        const bestSeedOttId = currentSeedState.ottId ?? incoming.ottId;

        const enrichedSeed: TaxonNode = {
          ...currentSeedState,
          isExtinct: matchingSeed.isExtinct,
          parentId: bestSeedParentId,
          childrenIds: mergedSeedChildren,
          ancestorPathIds: bestSeedAncestors,
          imageUrl: bestSeedImage,
          ...(bestSeedMedia ? { media: bestSeedMedia } : {}),
          ...(bestSeedPbdbTaxonNo !== undefined ? { pbdbTaxonNo: bestSeedPbdbTaxonNo } : {}),
          ...(bestSeedOttId !== undefined ? { ottId: bestSeedOttId } : {}),
          ...(bestSeedEnrichment ? { enrichment: bestSeedEnrichment } : {}),
        };

        if (!areTaxonNodesEqual(enrichedSeed, currentSeedState)) {
          absorbedTaxa.set(matchingSeed.id, enrichedSeed);
          updated++;
        }
        continue;
      }

      // Unseeded / absorbed node path
      let existingEntry = absorbedTaxa.get(incoming.id) ?? null;
      if (!existingEntry) {
        for (const candidate of absorbedTaxa.values()) {
          if (candidate.scientificName.trim().toLowerCase() === normSci) {
            existingEntry = candidate;
            break;
          }
        }
      }

      const canonicalId = existingEntry?.id ?? incoming.id;
      if (incoming.id !== canonicalId) {
        idAliases.set(incoming.id, canonicalId);
      }

      let finalAncestorIds: string[] = [];
      if (normalizedAncestorIds.length > 0) {
        finalAncestorIds = [...normalizedAncestorIds];
        if (finalAncestorIds[finalAncestorIds.length - 1] !== canonicalId) {
          finalAncestorIds = finalAncestorIds.filter((aid) => aid !== incoming.id);
          if (!finalAncestorIds.includes(canonicalId)) {
            finalAncestorIds.push(canonicalId);
          }
        }
      }

      const incomingCommon = sanitizeVernacularCommonName(incoming.commonName);
      let merged: TaxonNode;
      if (!existingEntry) {
        const safeParentId =
          normalizedParentId !== null && normalizedParentId !== canonicalId
            ? normalizedParentId
            : null;
        const safeChildrenIds = normalizedChildrenIds.filter((cid) => cid !== canonicalId);
        const incomingEnrichment = sanitizeTaxonEnrichment(incoming.enrichment);
        newlyAdded++;
        newlyDiscoveredInSession.add(canonicalId);
        const baseNewNode: TaxonNode = {
          ...incoming,
          id: canonicalId,
          commonName: incomingCommon,
          imageUrl: isPlaceholderImageUrl(incoming.imageUrl) ? null : incoming.imageUrl,
          parentId: safeParentId,
          childrenIds: safeChildrenIds,
          ancestorPathIds: finalAncestorIds,
          ...(incomingEnrichment ? { enrichment: incomingEnrichment } : { enrichment: undefined }),
        };
        if (!incomingEnrichment) {
          delete (baseNewNode as { enrichment?: TaxonEnrichmentMetadata }).enrichment;
        }
        merged = normalizeTaxonExtinction(baseNewNode);
      } else {
        const mergedChildren = dedupeStrings(
          [...existingEntry.childrenIds, ...normalizedChildrenIds]
            .map(resolveCanonicalId)
            .filter((cid) => cid !== canonicalId),
        );

        let bestParentId: string | null;
        if (
          normalizedParentId !== null &&
          normalizedParentId !== canonicalId &&
          (existingEntry.parentId === null || isGenericBridgeNode(existingEntry.parentId))
        ) {
          bestParentId = normalizedParentId;
        } else if (existingEntry.parentId !== null) {
          const canonExistingParent = resolveCanonicalId(existingEntry.parentId);
          bestParentId = canonExistingParent !== canonicalId ? canonExistingParent : null;
        } else {
          bestParentId =
            normalizedParentId !== null && normalizedParentId !== canonicalId
              ? normalizedParentId
              : null;
        }

        const bestAncestors =
          finalAncestorIds.length >= existingEntry.ancestorPathIds.length &&
          finalAncestorIds.length > 0
            ? finalAncestorIds
            : dedupeStrings(existingEntry.ancestorPathIds.map(resolveCanonicalId));

        let bestDescription: string;
        if (
          !isPlaceholderDescription(incoming.description) &&
          (isPlaceholderDescription(existingEntry.description) ||
            (existingEntry.description.startsWith('Fossil record from ') &&
              !incoming.description.startsWith('Fossil record from ')))
        ) {
          bestDescription = incoming.description;
        } else if (
          incoming.description.length > existingEntry.description.length &&
          !isPlaceholderDescription(incoming.description) &&
          !incoming.description.startsWith('Fossil record from ')
        ) {
          bestDescription = incoming.description;
        } else if (existingEntry.description.trim().length > 0) {
          bestDescription = existingEntry.description;
        } else {
          bestDescription = incoming.description;
        }

        const bestGeologicalPeriod =
          !isGenericGeologicalPeriod(incoming.geologicalPeriod) &&
          isGenericGeologicalPeriod(existingEntry.geologicalPeriod)
            ? incoming.geologicalPeriod
            : existingEntry.geologicalPeriod;

        const bestTemporalRange =
          !isGenericTemporalRange(incoming.temporalRange) &&
          isGenericTemporalRange(existingEntry.temporalRange)
            ? incoming.temporalRange
            : existingEntry.temporalRange;

        let bestSynapomorphy: string;
        if (
          !isPlaceholderSynapomorphy(incoming.synapomorphy) &&
          isPlaceholderSynapomorphy(existingEntry.synapomorphy)
        ) {
          bestSynapomorphy = incoming.synapomorphy;
        } else if (existingEntry.synapomorphy.trim().length > 0) {
          bestSynapomorphy = existingEntry.synapomorphy;
        } else {
          bestSynapomorphy = incoming.synapomorphy;
        }

        const isBundledSeedAssetUrl = (url: string | null | undefined): boolean =>
          Boolean(url && url.trim().startsWith('/images/taxa/'));

        const normalizeOptionalUrl = (url: string | null | undefined): string | null => {
          if (!url || isPlaceholderImageUrl(url)) return null;
          const normalized = normalizeWikimediaImageUrl(url);
          return normalized.length > 0 ? normalized : null;
        };

        const normalizeOptionalMedia = (
          media: TaxonMediaAttribution | undefined,
        ): TaxonMediaAttribution | undefined => {
          if (!media || isPlaceholderImageUrl(media.imageUrl)) return undefined;
          const normalizedUrl = normalizeWikimediaImageUrl(media.imageUrl);
          if (!normalizedUrl) return undefined;
          return normalizedUrl === media.imageUrl
            ? media
            : { ...media, imageUrl: normalizedUrl };
        };

        const existingUrl = normalizeOptionalUrl(existingEntry.imageUrl);
        const incomingUrl = normalizeOptionalUrl(incoming.imageUrl);
        const existingMediaNorm = normalizeOptionalMedia(existingEntry.media);
        const incomingMediaNorm = normalizeOptionalMedia(incoming.media);

        const bestImageUrl = isBundledSeedAssetUrl(existingUrl)
          ? existingUrl
          : existingUrl ?? incomingUrl;

        const bestMedia = isBundledSeedAssetUrl(existingMediaNorm?.imageUrl)
          ? existingMediaNorm
          : isBundledSeedAssetUrl(existingUrl)
            ? existingEntry.media
            : existingMediaNorm ?? incomingMediaNorm ?? existingEntry.media;

        const bestStratigraphy = existingEntry.stratigraphy ?? incoming.stratigraphy;
        const bestPbdbTaxonNo = existingEntry.pbdbTaxonNo ?? incoming.pbdbTaxonNo;
        const bestOttId = existingEntry.ottId ?? incoming.ottId;
        const bestEnrichment = mergeTaxonEnrichment(
          existingEntry.enrichment,
          incoming.enrichment,
        );

        const existingCommon = seedTaxa.has(canonicalId)
          ? existingEntry.commonName
          : sanitizeVernacularCommonName(existingEntry.commonName);

        const candidateNode: TaxonNode = {
          ...existingEntry,
          commonName: existingCommon ?? incomingCommon,
          imageUrl: bestImageUrl,
          isExtinct: existingEntry.isExtinct || incoming.isExtinct,
          extinctionTime: existingEntry.extinctionTime ?? incoming.extinctionTime,
          geologicalPeriod: bestGeologicalPeriod,
          temporalRange: bestTemporalRange,
          description: bestDescription,
          synapomorphy: bestSynapomorphy,
          parentId: bestParentId,
          childrenIds: mergedChildren,
          ancestorPathIds: bestAncestors,
          ...(bestMedia ? { media: bestMedia } : {}),
          ...(bestStratigraphy ? { stratigraphy: bestStratigraphy } : {}),
          ...(bestPbdbTaxonNo !== undefined ? { pbdbTaxonNo: bestPbdbTaxonNo } : {}),
          ...(bestOttId !== undefined ? { ottId: bestOttId } : {}),
          ...(bestEnrichment ? { enrichment: bestEnrichment } : {}),
        };

        merged = normalizeTaxonExtinction(candidateNode);
        if (!areTaxonNodesEqual(merged, existingEntry)) {
          updated++;
        }
      }

      setAbsorbedEntry(canonicalId, merged);

      // Bidirectional parent <-> child registration and re-parenting
      if (merged.parentId) {
        const canonPid = resolveCanonicalId(merged.parentId);
        if (canonPid !== canonicalId) {
          addDynamicChild(canonPid, canonicalId);
        }
      }

      if (merged.childrenIds.length > 0) {
        for (const rawChildId of merged.childrenIds) {
          const canonChildId = resolveCanonicalId(rawChildId);
          if (canonChildId === canonicalId) continue;
          addDynamicChild(canonicalId, canonChildId);

          const childNode = absorbedTaxa.get(canonChildId) ?? seedTaxa.get(canonChildId);
          if (!childNode) continue;

          if (
            childNode.parentId !== canonicalId &&
            isMoreSpecificParent(canonicalId, childNode.parentId, childNode.rank)
          ) {
            let updatedAncestors: readonly string[];
            if (!childNode.ancestorPathIds.includes(canonicalId)) {
              const base = childNode.ancestorPathIds.slice(0, -1);
              if (merged.parentId) {
                const canonMPid = resolveCanonicalId(merged.parentId);
                if (canonMPid !== canonicalId && !base.includes(canonMPid)) {
                  base.push(canonMPid);
                }
              }
              base.push(canonicalId);
              base.push(canonChildId);
              updatedAncestors = dedupeStrings(base);
            } else {
              updatedAncestors = childNode.ancestorPathIds;
            }

            const reparentedChild = normalizeTaxonExtinction({
              ...childNode,
              parentId: canonicalId,
              ancestorPathIds: updatedAncestors,
            });
            setAbsorbedEntry(canonChildId, reparentedChild);
            updated++;
          }
        }
      }

      if (cleanQuery) {
        addQueryIndex(cleanQuery, canonicalId);
      }
    }

    if (normalizeExtinctionAcrossCache()) {
      updated++;
    }

    enforceAbsorbedCacheLimit(MAX_ABSORBED_TAXA_CACHE);

    return getAbsorptionReport(newlyAdded, updated);
  }

  function registerDynamicTaxon(taxon: TaxonNode): void {
    absorbTaxa([taxon], null);
  }

  function isAbsorbedTaxon(taxonId: string): boolean {
    const canon = resolveCanonicalId(taxonId);
    return !seedTaxa.has(canon) && absorbedTaxa.has(canon);
  }

  function isNewlyDiscoveredInSession(taxonId: string): boolean {
    const canon = resolveCanonicalId(taxonId);
    return newlyDiscoveredInSession.has(canon);
  }

  function updateTaxonImage(
    taxonId: string,
    imageUrl: string,
    media?: TaxonMediaAttribution,
  ): void {
    if (isPlaceholderImageUrl(imageUrl)) return;
    const canonId = resolveCanonicalId(taxonId);
    const current = getTaxonById(canonId);
    if (!current) return;

    const mediaUnchanged = media === undefined || areMediaEqual(current.media, media);
    if (current.imageUrl === imageUrl && mediaUnchanged) return;

    const updatedNode: TaxonNode = {
      ...current,
      imageUrl,
      ...(media ? { media } : {}),
    };
    setAbsorbedEntry(canonId, updatedNode);
    enforceAbsorbedCacheLimit(MAX_ABSORBED_TAXA_CACHE);
  }

  function getAllTaxa(): readonly TaxonNode[] {
    const combined = new Map<string, TaxonNode>();
    for (const seed of seedList) {
      const latest = absorbedTaxa.get(seed.id) ?? seed;
      combined.set(latest.scientificName.trim().toLowerCase(), latest);
    }
    for (const taxon of absorbedTaxa.values()) {
      const key = taxon.scientificName.trim().toLowerCase();
      if (!combined.has(key)) {
        combined.set(key, normalizeTaxonExtinction(taxon));
      }
    }
    return [...combined.values()];
  }

  function getFeaturedTaxa(): readonly TaxonNode[] {
    const featured: TaxonNode[] = [];
    for (const id of FEATURED_TAXON_IDS) {
      const node = getTaxonById(id);
      if (node) featured.push(node);
    }
    return featured;
  }

  function rankAndSortResults(
    query: string,
    candidates: readonly TaxonNode[],
  ): readonly TaxonNode[] {
    const q = query.trim().toLowerCase();
    if (!q) return candidates;

    const qStem = removeTrailingS(q);
    const qPlural = `${qStem}s`;
    const wordRegex = new RegExp(`\\b${escapeRegex(qStem)}s?\\b`, 'i');

    const deduped = new Map<string, TaxonNode>();
    for (const candidate of candidates) {
      const key = candidate.scientificName.trim().toLowerCase();
      if (!deduped.has(key)) {
        deduped.set(key, candidate);
      }
    }

    return [...deduped.values()].sort((a, b) => {
      const tierDiff =
        computeMatchTier(a, q, qStem, qPlural, wordRegex) -
        computeMatchTier(b, q, qStem, qPlural, wordRegex);
      if (tierDiff !== 0) return tierDiff;

      const extinctDiff = (!a.isExtinct ? 0 : 1) - (!b.isExtinct ? 0 : 1);
      if (extinctDiff !== 0) return extinctDiff;

      const aHasCommon = a.commonName && a.commonName.trim().length > 0 ? 0 : 1;
      const bHasCommon = b.commonName && b.commonName.trim().length > 0 ? 0 : 1;
      if (aHasCommon !== bHasCommon) return aHasCommon - bHasCommon;

      const rankDiff = rankGroupScore(a.rank) - rankGroupScore(b.rank);
      if (rankDiff !== 0) return rankDiff;

      const aHasImg =
        a.imageUrl && a.imageUrl.trim().length > 0 && !isPlaceholderImageUrl(a.imageUrl)
          ? 0
          : 1;
      const bHasImg =
        b.imageUrl && b.imageUrl.trim().length > 0 && !isPlaceholderImageUrl(b.imageUrl)
          ? 0
          : 1;
      if (aHasImg !== bHasImg) return aHasImg - bHasImg;

      return compareLex(
        a.commonName ?? a.scientificName,
        b.commonName ?? b.scientificName,
      );
    });
  }

  function searchAllLocal(query: string): readonly TaxonNode[] {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) return getFeaturedTaxa();

    const qStem = removeTrailingS(cleanQuery);
    const qPlural = `${qStem}s`;
    const wordRegex = new RegExp(`\\b${escapeRegex(qStem)}s?\\b`, 'i');
    const pool = getAllTaxa();

    const matchingCladeIds = new Set<string>();
    for (const taxon of pool) {
      if (computeMatchTier(taxon, cleanQuery, qStem, qPlural, wordRegex) <= 2) {
        matchingCladeIds.add(taxon.id);
      }
    }

    const queryIndexedIds = new Set<string>();
    for (const [cachedQuery, ids] of queryCacheIndex.entries()) {
      if (
        cachedQuery === cleanQuery ||
        cachedQuery === qStem ||
        wordRegex.test(cachedQuery)
      ) {
        for (const id of ids) {
          queryIndexedIds.add(resolveCanonicalId(id));
        }
      }
    }

    const matches = pool.filter((taxon) => {
      const sci = taxon.scientificName.toLowerCase();
      const com = (taxon.commonName ?? '').toLowerCase();
      const rank = getRankLabel(taxon.rank).toLowerCase();
      const domain = getDomainMeta(taxon.domain).displayName.toLowerCase();
      const desc = taxon.description.toLowerCase();
      const syn = taxon.synapomorphy.toLowerCase();

      return (
        queryIndexedIds.has(taxon.id) ||
        sci.includes(cleanQuery) ||
        com.includes(cleanQuery) ||
        sci.includes(qStem) ||
        com.includes(qStem) ||
        rank.includes(cleanQuery) ||
        domain.includes(cleanQuery) ||
        wordRegex.test(desc) ||
        wordRegex.test(syn) ||
        taxon.ancestorPathIds.some((aid) =>
          matchingCladeIds.has(resolveCanonicalId(aid)),
        ) ||
        (taxon.parentId !== null &&
          matchingCladeIds.has(resolveCanonicalId(taxon.parentId)))
      );
    });

    return rankAndSortResults(cleanQuery, matches);
  }

  function searchTypeahead(query: string, limit = 10): readonly TaxonNode[] {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) return getFeaturedTaxa().slice(0, limit);
    const matched = searchAllLocal(cleanQuery);
    return rankAndSortResults(cleanQuery, matched).slice(0, limit);
  }

  function getAncestryToLuca(taxonId: string): readonly AncestryStep[] {
    const target = getTaxonById(taxonId);
    if (!target) return [];

    const lineageIds: string[] = [];
    if (target.ancestorPathIds.length > 0) {
      for (const rawId of target.ancestorPathIds) {
        const canon = resolveCanonicalId(rawId);
        if (!lineageIds.includes(canon)) {
          lineageIds.push(canon);
        }
      }
      if (!lineageIds.includes(target.id)) {
        lineageIds.push(target.id);
      }
    } else {
      let current: TaxonNode | null = target;
      const reversePath: string[] = [];
      const visited = new Set<string>();
      while (current !== null && !visited.has(current.id)) {
        visited.add(current.id);
        reversePath.push(current.id);
        current = current.parentId ? getTaxonById(current.parentId) : null;
      }
      reversePath.reverse();
      lineageIds.push(...reversePath);
    }

    const seenIds = new Set<string>();
    const resolvedNodes: TaxonNode[] = [];
    for (const id of lineageIds) {
      const node = getTaxonById(id);
      if (node && !seenIds.has(node.id)) {
        seenIds.add(node.id);
        resolvedNodes.push(node);
      }
    }

    const total = resolvedNodes.length;
    return resolvedNodes.map((taxon, index) => ({
      taxon,
      stepIndex: index,
      totalSteps: total,
      isRoot: index === 0,
      isTarget: index === total - 1,
      divergenceAge: taxon.temporalRange,
    }));
  }

  function computeMrcaComparison(
    taxonAId: string,
    taxonBId: string,
  ): MrcaComparisonResult | null {
    const nodeA = getTaxonById(taxonAId);
    const nodeB = getTaxonById(taxonBId);
    if (!nodeA || !nodeB) return null;

    const pathA = getAncestryToLuca(nodeA.id).map((step) => step.taxon);
    const pathB = getAncestryToLuca(nodeB.id).map((step) => step.taxon);
    if (pathA.length === 0 || pathB.length === 0) return null;

    const bIndexById = new Map<string, number>();
    const bIndexBySci = new Map<string, number>();
    pathB.forEach((taxon, idx) => {
      bIndexById.set(taxon.id, idx);
      bIndexBySci.set(taxon.scientificName.trim().toLowerCase(), idx);
    });

    let mrcaIdxA = 0;
    let mrcaIdxB = 0;

    for (let i = pathA.length - 1; i >= 0; i--) {
      const cand = pathA[i];
      if (!cand) continue;
      const matchB =
        bIndexById.get(cand.id) ??
        bIndexBySci.get(cand.scientificName.trim().toLowerCase());
      if (matchB !== undefined) {
        mrcaIdxA = i;
        mrcaIdxB = matchB;
        break;
      }
    }

    const mrca = pathA[mrcaIdxA];
    if (!mrca) return null;

    const sharedFromLuca = pathA.slice(0, mrcaIdxA + 1);
    const branchToA = mrcaIdxA < pathA.length - 1 ? pathA.slice(mrcaIdxA + 1) : [];
    const branchToB = mrcaIdxB < pathB.length - 1 ? pathB.slice(mrcaIdxB + 1) : [];

    return {
      taxonA: nodeA,
      taxonB: nodeB,
      mrca,
      sharedPathFromLuca: sharedFromLuca,
      branchToA,
      branchToB,
    };
  }

  function getParentTaxon(taxonId: string): TaxonNode | null {
    const current = getTaxonById(taxonId);
    if (!current) return null;

    if (current.parentId) {
      const canonPid = resolveCanonicalId(current.parentId);
      if (canonPid !== current.id) {
        const parent = getTaxonById(canonPid);
        if (parent && parent.id !== current.id) {
          return parent;
        }
      }
    }

    const seen = new Set<string>();
    const resolvedAncestors: TaxonNode[] = [];
    for (const aid of current.ancestorPathIds) {
      const anc = getTaxonById(aid);
      if (anc && !seen.has(anc.id)) {
        seen.add(anc.id);
        resolvedAncestors.push(anc);
      }
    }

    const idx = resolvedAncestors.findIndex((a) => a.id === current.id);
    if (idx > 0) {
      return resolvedAncestors[idx - 1] ?? null;
    }
    if (
      resolvedAncestors.length > 0 &&
      resolvedAncestors[resolvedAncestors.length - 1]?.id !== current.id
    ) {
      return resolvedAncestors[resolvedAncestors.length - 1] ?? null;
    }

    for (const [pid, childSet] of dynamicChildrenByParentId.entries()) {
      const canonPid = resolveCanonicalId(pid);
      if (childSet.has(current.id) && canonPid !== current.id) {
        const parent = getTaxonById(canonPid);
        if (parent && parent.id !== current.id) return parent;
      }
    }

    for (const candidate of getAllTaxa()) {
      if (
        candidate.id !== current.id &&
        candidate.childrenIds.some((cid) => resolveCanonicalId(cid) === current.id)
      ) {
        return candidate;
      }
    }

    return null;
  }

  function getChildren(taxonId: string): readonly TaxonNode[] {
    const parent = getTaxonById(taxonId);
    if (!parent) return [];
    const canonicalParentId = parent.id;
    const parentNormSci = parent.scientificName.trim().toLowerCase();

    const directFromParent: TaxonNode[] = [];
    for (const cid of parent.childrenIds) {
      const child = getTaxonById(cid);
      if (child) directFromParent.push(child);
    }

    const dynamicChildren: TaxonNode[] = [];
    const dynSet = dynamicChildrenByParentId.get(canonicalParentId);
    if (dynSet) {
      for (const cid of dynSet) {
        const child = getTaxonById(cid);
        if (child) dynamicChildren.push(child);
      }
    }

    const byParentPointer = getAllTaxa().filter((node) => {
      if (!node.parentId) return false;
      return (
        resolveCanonicalId(node.parentId) === canonicalParentId ||
        node.parentId === taxonId
      );
    });

    const parentIsExtinctClade = parent.isExtinct && canonicalParentId !== 'luca';

    const seenIds = new Set<string>();
    const seenSci = new Set<string>();
    const combined: TaxonNode[] = [];

    for (const candidate of [...directFromParent, ...dynamicChildren, ...byParentPointer]) {
      const normSci = candidate.scientificName.trim().toLowerCase();
      if (candidate.id === canonicalParentId || normSci === parentNormSci) continue;
      if (seenIds.has(candidate.id) || seenSci.has(normSci)) continue;
      seenIds.add(candidate.id);
      seenSci.add(normSci);

      const normalized =
        parentIsExtinctClade && !candidate.isExtinct
          ? normalizeTaxonExtinction({
              ...candidate,
              isExtinct: true,
              parentId: candidate.parentId ?? canonicalParentId,
            })
          : normalizeTaxonExtinction(candidate);

      combined.push(normalized);
    }

    return combined.sort((a, b) => {
      const extinctDiff = (!a.isExtinct ? 0 : 1) - (!b.isExtinct ? 0 : 1);
      if (extinctDiff !== 0) return extinctDiff;

      const aHasCommon = a.commonName && a.commonName.trim().length > 0 ? 0 : 1;
      const bHasCommon = b.commonName && b.commonName.trim().length > 0 ? 0 : 1;
      if (aHasCommon !== bHasCommon) return aHasCommon - bHasCommon;

      return compareLex(a.scientificName, b.scientificName);
    });
  }

  function getSisterTaxa(taxonId: string): readonly TaxonNode[] {
    const current = getTaxonById(taxonId);
    if (!current) return [];
    const parent = getParentTaxon(current.id);
    if (!parent) return [];
    const normCurrentSci = current.scientificName.trim().toLowerCase();
    return getChildren(parent.id).filter(
      (sibling) =>
        sibling.id !== current.id &&
        sibling.scientificName.trim().toLowerCase() !== normCurrentSci,
    );
  }

  function filterByDomain(domain: DomainId | null): readonly TaxonNode[] {
    const all = getAllTaxa();
    if (domain === null) return all;
    return all.filter((taxon) => taxon.domain === domain);
  }

  function filterByExtinction(isExtinct: boolean): readonly TaxonNode[] {
    return getAllTaxa().filter((taxon) => taxon.isExtinct === isExtinct);
  }

  function getTaxaRecord(): Readonly<Record<string, TaxonNode>> {
    const record: Record<string, TaxonNode> = {};
    for (const taxon of getAllTaxa()) {
      record[taxon.id] = taxon;
    }
    return record;
  }

  function exportAbsorbedCache(
    maxEntries: number = MAX_ABSORBED_TAXA_CACHE,
  ): SerializedTaxonomyCache {
    const limit = Math.max(0, Math.floor(maxEntries));
    const seedEnrichments: TaxonNode[] = [];
    const unseeded: TaxonNode[] = [];

    for (const taxon of absorbedTaxa.values()) {
      if (seedTaxa.has(taxon.id)) {
        seedEnrichments.push(taxon);
      } else {
        unseeded.push(taxon);
      }
    }

    const retainedUnseeded = limit > 0 ? unseeded.slice(-limit) : [];
    const exportedTaxa = [...seedEnrichments, ...retainedUnseeded];
    const retainedIds = new Set<string>(exportedTaxa.map((t) => t.id));

    const queries: Record<string, readonly string[]> = {};
    for (const [q, idSet] of queryCacheIndex.entries()) {
      const kept = [...idSet].filter(
        (id) => retainedIds.has(id) || seedTaxa.has(id),
      );
      if (kept.length > 0) {
        queries[q] = kept;
      }
    }

    const dynamicChildren: Record<string, readonly string[]> = {};
    for (const [pid, childSet] of dynamicChildrenByParentId.entries()) {
      if (!retainedIds.has(pid) && !seedTaxa.has(pid)) continue;
      const keptChildren = [...childSet].filter(
        (cid) => retainedIds.has(cid) || seedTaxa.has(cid),
      );
      if (keptChildren.length > 0) {
        dynamicChildren[pid] = keptChildren;
      }
    }

    return {
      version: 1,
      taxa: exportedTaxa,
      queries,
      dynamicChildren,
    };
  }

  function hydrateAbsorbedCache(
    snapshot: SerializedTaxonomyCache | null | undefined,
  ): number {
    if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.taxa)) {
      return 0;
    }

    let loadedCount = 0;
    const skippedIds = new Set<string>();
    const rawNodesById = new Map<string, TaxonNode>();
    for (const rawNode of snapshot.taxa) {
      if (rawNode && typeof rawNode.id === 'string' && rawNode.id.trim().length > 0) {
        rawNodesById.set(rawNode.id, rawNode);
      }
    }

    const resolveRankForHydration = (id: string | null | undefined): TaxonRankId | null => {
      if (!id) return null;
      return seedTaxa.get(id)?.rank ?? rawNodesById.get(id)?.rank ?? null;
    };

    for (const rawNode of snapshot.taxa) {
      if (
        !rawNode ||
        typeof rawNode.id !== 'string' ||
        rawNode.id.trim().length === 0 ||
        typeof rawNode.scientificName !== 'string' ||
        rawNode.scientificName.trim().length === 0
      ) {
        continue;
      }

      const isSeedNode = seedTaxa.has(rawNode.id);
      if (!isSeedNode && isInvalidOrNonCladisticTaxonName(rawNode.scientificName)) {
        skippedIds.add(rawNode.id);
        continue;
      }

      const parentRank = resolveRankForHydration(rawNode.parentId);
      if (
        !isSeedNode &&
        rawNode.rank === 'subspecies' &&
        parentRank === 'species'
      ) {
        skippedIds.add(rawNode.id);
        continue;
      }

      const seedChildren = seedTaxa.get(rawNode.id)?.childrenIds ?? [];
      const isTerminalRank = rawNode.rank === 'species' || rawNode.rank === 'subspecies';
      const cleanedChildrenIds = isTerminalRank
        ? [...seedChildren]
        : Array.isArray(rawNode.childrenIds)
          ? rawNode.childrenIds.filter(
              (c: unknown): c is string =>
                typeof c === 'string' && c.length > 0 && !skippedIds.has(c),
            )
          : [];

      const seedNode = seedTaxa.get(rawNode.id);
      const isBundledSeedImage = Boolean(
        seedNode?.imageUrl && seedNode.imageUrl.trim().startsWith('/images/taxa/'),
      );
      const normalizedRawImageUrl =
        rawNode.imageUrl && !isPlaceholderImageUrl(rawNode.imageUrl)
          ? normalizeWikimediaImageUrl(rawNode.imageUrl) || null
          : null;
      const normalizedRawMedia =
        rawNode.media && !isPlaceholderImageUrl(rawNode.media.imageUrl)
          ? (() => {
              const normUrl = normalizeWikimediaImageUrl(rawNode.media.imageUrl);
              if (!normUrl) return undefined;
              return normUrl === rawNode.media.imageUrl
                ? rawNode.media
                : { ...rawNode.media, imageUrl: normUrl };
            })()
          : undefined;

      const resolvedImageUrl = isBundledSeedImage
        ? seedNode!.imageUrl
        : normalizedRawImageUrl ?? seedNode?.imageUrl ?? null;
      const resolvedMedia = isBundledSeedImage
        ? seedNode!.media
        : normalizedRawMedia ?? (normalizedRawImageUrl === null ? seedNode?.media : undefined);

      const sanitizedRawCommon = sanitizeVernacularCommonName(
        typeof rawNode.commonName === 'string' ? rawNode.commonName : null,
      );
      const resolvedCommonName = seedNode
        ? (seedNode.commonName ?? sanitizedRawCommon)
        : sanitizedRawCommon;
      const resolvedEnrichment = sanitizeTaxonEnrichment(rawNode.enrichment);
      const resolvedPbdbTaxonNo =
        seedNode?.pbdbTaxonNo ?? sanitizePositiveFiniteNumber(rawNode.pbdbTaxonNo);
      const resolvedOttId =
        seedNode?.ottId ?? sanitizePositiveFiniteNumber(rawNode.ottId);

      const cleanedNode: TaxonNode = seedNode
        ? {
            ...rawNode,
            commonName: resolvedCommonName,
            isExtinct: seedNode.isExtinct,
            extinctionTime: seedNode.extinctionTime,
            temporalRange: seedNode.temporalRange,
            geologicalPeriod: seedNode.geologicalPeriod,
            synapomorphy: seedNode.synapomorphy,
            description: seedNode.description,
            habitat: seedNode.habitat,
            dietOrMetabolism: seedNode.dietOrMetabolism,
            fossilOrDiscoveryLocation:
              seedNode.fossilOrDiscoveryLocation ?? rawNode.fossilOrDiscoveryLocation ?? null,
            imageUrl: resolvedImageUrl,
            ...(resolvedMedia ? { media: resolvedMedia } : { media: undefined }),
            ...(seedNode.stratigraphy ?? rawNode.stratigraphy
              ? { stratigraphy: seedNode.stratigraphy ?? rawNode.stratigraphy }
              : {}),
            ...(resolvedPbdbTaxonNo !== undefined ? { pbdbTaxonNo: resolvedPbdbTaxonNo } : {}),
            ...(resolvedOttId !== undefined ? { ottId: resolvedOttId } : {}),
            ...(resolvedEnrichment
              ? { enrichment: resolvedEnrichment }
              : { enrichment: undefined }),
            childrenIds: cleanedChildrenIds,
            ancestorPathIds: Array.isArray(rawNode.ancestorPathIds)
              ? rawNode.ancestorPathIds.filter(
                  (a: unknown): a is string => typeof a === 'string' && a.length > 0,
                )
              : [],
          }
        : {
            ...rawNode,
            commonName: resolvedCommonName,
            imageUrl: resolvedImageUrl,
            ...(resolvedMedia ? { media: resolvedMedia } : { media: undefined }),
            ...(resolvedPbdbTaxonNo !== undefined ? { pbdbTaxonNo: resolvedPbdbTaxonNo } : {}),
            ...(resolvedOttId !== undefined ? { ottId: resolvedOttId } : {}),
            ...(resolvedEnrichment
              ? { enrichment: resolvedEnrichment }
              : { enrichment: undefined }),
            childrenIds: cleanedChildrenIds,
            ancestorPathIds: Array.isArray(rawNode.ancestorPathIds)
              ? rawNode.ancestorPathIds.filter(
                  (a: unknown): a is string => typeof a === 'string' && a.length > 0,
                )
              : [],
          };
      if (!resolvedMedia) {
        delete (cleanedNode as { media?: TaxonMediaAttribution }).media;
      }
      if (!resolvedEnrichment) {
        delete (cleanedNode as { enrichment?: TaxonEnrichmentMetadata }).enrichment;
      }

      setAbsorbedEntry(cleanedNode.id, cleanedNode);
      loadedCount++;
    }

    for (const cleanedNode of absorbedTaxa.values()) {
      if (cleanedNode.parentId && !skippedIds.has(cleanedNode.parentId)) {
        const parentRank = resolveRankForHydration(cleanedNode.parentId);
        const parentIsTerminal = parentRank === 'species' || parentRank === 'subspecies';
        if (!parentIsTerminal || seedTaxa.get(cleanedNode.parentId)?.childrenIds.includes(cleanedNode.id)) {
          addDynamicChild(cleanedNode.parentId, cleanedNode.id);
        }
      }
      const nodeIsTerminal = cleanedNode.rank === 'species' || cleanedNode.rank === 'subspecies';
      for (const cid of cleanedNode.childrenIds) {
        if (skippedIds.has(cid)) continue;
        if (!nodeIsTerminal || seedTaxa.get(cleanedNode.id)?.childrenIds.includes(cid)) {
          addDynamicChild(cleanedNode.id, cid);
        }
      }
    }

    if (snapshot.dynamicChildren && typeof snapshot.dynamicChildren === 'object') {
      for (const [pid, childIds] of Object.entries(snapshot.dynamicChildren)) {
        if (skippedIds.has(pid) || !Array.isArray(childIds)) continue;
        const parentRank = resolveRankForHydration(pid);
        const parentIsTerminal = parentRank === 'species' || parentRank === 'subspecies';
        for (const cid of childIds) {
          if (typeof cid !== 'string' || cid.length === 0 || skippedIds.has(cid)) continue;
          if (parentIsTerminal && !seedTaxa.get(pid)?.childrenIds.includes(cid)) {
            continue;
          }
          addDynamicChild(pid, cid);
        }
      }
    }

    if (snapshot.queries && typeof snapshot.queries === 'object') {
      for (const [q, ids] of Object.entries(snapshot.queries)) {
        if (!Array.isArray(ids)) continue;
        for (const id of ids) {
          if (typeof id === 'string' && id.length > 0 && !skippedIds.has(id)) {
            addQueryIndex(q, id);
          }
        }
      }
    }

    enforceAbsorbedCacheLimit(MAX_ABSORBED_TAXA_CACHE);
    normalizeExtinctionAcrossCache();

    return loadedCount;
  }

  function clearDynamicCacheForTesting(): void {
    absorbedTaxa.clear();
    idAliases.clear();
    dynamicChildrenByParentId.clear();
    queryCacheIndex.clear();
    newlyDiscoveredInSession.clear();
  }

  return {
    getSeedTaxonCount: () => seedTaxa.size,
    getAbsorbedCount: () => {
      let count = 0;
      for (const id of absorbedTaxa.keys()) {
        if (!seedTaxa.has(id)) count++;
      }
      return count;
    },
    getTaxonById,
    findSeedByScientificName,
    findTaxonByScientificName,
    getAllTaxa,
    getFeaturedTaxa,
    getParentTaxon,
    getChildren,
    getSisterTaxa,
    getAncestryToLuca,
    computeMrcaComparison,
    searchTypeahead,
    searchAllLocal,
    rankAndSortResults,
    inferIsExtinct,
    normalizeTaxonExtinction,
    absorbTaxa,
    getAbsorptionReport,
    registerDynamicTaxon,
    isAbsorbedTaxon,
    isNewlyDiscoveredInSession,
    isPlaceholderImageUrl,
    updateTaxonImage,
    filterByDomain,
    filterByExtinction,
    getTaxaRecord,
    exportAbsorbedCache,
    hydrateAbsorbedCache,
    clearDynamicCacheForTesting,
  };
}

export const taxonomyDatabase: TaxonomyDatabaseInstance = createTaxonomyDatabase(SEED_TAXA);
