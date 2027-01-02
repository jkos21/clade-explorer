import type {
  DomainId,
  TaxonEnrichmentMetadata,
  TaxonMediaAttribution,
  TaxonNode,
  TaxonRankId,
} from '../domain/contracts.ts';
import {
  isInvalidOrNonCladisticTaxonName,
  isPlaceholderImageUrl,
} from '../domain/extinctionInference.ts';
import { ageMaToGeologicalPeriod } from '../domain/geochronology.ts';
import {
  getRankLabel,
  isPlaceholderDescription,
  isPlaceholderSynapomorphy,
  sanitizeVernacularCommonName,
  type TaxonomyDatabaseInstance,
  taxonomyDatabase,
} from '../domain/taxonomyDatabase.ts';
import type {
  OnlineMrcaVerificationResult,
  OnlineTaxonResolutionResult,
  OnlineTaxonomyRepositoryContract,
} from './contracts.ts';
import {
  assertAllowedScientificMediaUrl,
  auditedScientificFetch,
  fetchOtolSyntheticMrca as fetchOtolSyntheticMrcaGateway,
} from './scientificApiClient.ts';
import {
  isBundledLocalTaxonImageUrl,
  isNonRepresentativeDiagramUrl,
  normalizeWikimediaThumbStepUrl,
} from './thumbnailService.ts';

export { isNonRepresentativeDiagramUrl };

const GBIF_BACKBONE_DATASET = 'd7dddbf4-2cf0-4f39-9b2a-bb099caae36c';
const GBIF_NOMENCLATURAL_ONLY_CONSTITUENTS: ReadonlySet<string> = new Set<string>([
  'c8227bb4-4143-443f-8cb2-51f9576aff14', // ZooBank DarwinCore Checklist Data
  '4cec8fef-f129-4966-89b7-4f8439aba058', // International Barcode of Life (iBOL) BINs
]);
const GBIF_NON_EXTANT_AUTHORITY_CONSTITUENTS: ReadonlySet<string> = new Set<string>([
  ...GBIF_NOMENCLATURAL_ONLY_CONSTITUENTS,
  'c33ce2f2-c3cc-43a5-a380-fe4526d63650', // GBIF stale PBDB snapshot (authoritative for extinct: true, not uncorroborated extant)
]);
const MAX_DYNAMIC_CACHE_ENTRIES = 300;
const MAX_IMAGE_CACHE_ENTRIES = 300;

const COARSE_BRIDGE_PARENT_IDS = new Set<string>([
  'laurasiatheria',
  'afrotheria',
  'protostomia',
  'insecta',
  'sauropsida',
  'spermatophyta',
  'fungi',
  'bacteria',
  'archaea',
]);

// ============================================================================
// STRICT API PAYLOAD INTERFACES (NO `any` TYPES)
// ============================================================================

interface InatPhotoPayload {
  id?: number;
  license_code?: string | null;
  attribution?: string | null;
  medium_url?: string | null;
  url?: string | null;
  native_page_url?: string | null;
}

interface InatTaxonPayload {
  id?: number;
  name?: string;
  preferred_common_name?: string | null;
  matched_term?: string | null;
  extinct?: boolean;
  rank?: string;
  iconic_taxon_name?: string | null;
  observations_count?: number;
  parent_id?: number | null;
  default_photo?: InatPhotoPayload | null;
  ancestors?: InatTaxonPayload[] | null;
  ancestor_ids?: number[] | null;
  children?: InatTaxonPayload[] | null;
}

interface InatTaxaResponse {
  results?: InatTaxonPayload[];
}

interface GbifVernacularPayload {
  vernacularName?: string;
  language?: string;
}

interface GbifSpeciesPayload {
  key?: number;
  usageKey?: number;
  matchType?: string;
  canonicalName?: string;
  scientificName?: string;
  taxonomicStatus?: string;
  rank?: string;
  origin?: string;
  constituentKey?: string;
  nameType?: string;
  issues?: string[];
  numDescendants?: number;
  extinct?: boolean;
  threatStatuses?: string[];
  habitats?: string[];
  kingdom?: string;
  kingdomKey?: number;
  phylum?: string;
  phylumKey?: number;
  class?: string;
  classKey?: number;
  order?: string;
  orderKey?: number;
  family?: string;
  familyKey?: number;
  genus?: string;
  genusKey?: number;
  parent?: string;
  parentKey?: number;
  vernacularName?: string;
  vernacularNames?: GbifVernacularPayload[];
}

interface GbifSearchResponse {
  results?: GbifSpeciesPayload[];
}

interface PbdbTaxonSummaryRecord {
  taxon_no?: number | string;
  orig_no?: number | string;
  taxon_name?: string;
  taxon_rank?: string;
  accepted_name?: string;
  difference?: string;
  is_extant?: string;
  firstapp_max_ma?: number;
  lastapp_min_ma?: number;
  early_interval?: string;
  late_interval?: string;
  n_occs?: number;
}

interface PbdbTaxaListResponse {
  records?: PbdbTaxonSummaryRecord[];
}

interface PbdbChildTaxonInfo {
  readonly taxonNo: string;
  readonly scientificName: string;
  readonly rank: TaxonRankId;
  readonly rawRank: string;
  readonly isExtinct: boolean;
  readonly isExtant: boolean;
  readonly isHardInvalid: boolean;
  readonly isSynonym: boolean;
  readonly earlyAgeMa: number | null;
  readonly lateAgeMa: number | null;
  readonly earlyInterval: string | null;
  readonly lateInterval: string | null;
  readonly occurrenceCount: number | null;
}

interface WikiSummaryPayload {
  title?: string;
  extract?: string;
  description?: string;
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
  content_urls?: { desktop?: { page?: string } };
}

interface MwPageImageItem {
  pageid?: number;
  title?: string;
  thumbnail?: { source?: string };
  original?: { source?: string };
}

interface MwPageImagesResponse {
  query?: {
    pages?: Record<string, MwPageImageItem> | MwPageImageItem[];
  };
}

interface CommonsExtMetadataField {
  value?: string;
}

interface CommonsImageInfoItem {
  url?: string;
  thumburl?: string;
  mime?: string;
  descriptionurl?: string;
  extmetadata?: {
    Artist?: CommonsExtMetadataField;
    LicenseShortName?: CommonsExtMetadataField;
  };
}

interface CommonsPageItem {
  pageid?: number;
  title?: string;
  imageinfo?: CommonsImageInfoItem[];
}

interface CommonsSearchResponse {
  query?: {
    pages?: Record<string, CommonsPageItem> | CommonsPageItem[];
  };
}

interface RawAncestorInfo {
  readonly id: string;
  readonly scientificName: string;
  readonly commonName: string | null;
  readonly rank: TaxonRankId;
  readonly isExtinct: boolean;
  readonly imageUrl: string | null;
  readonly media?: TaxonMediaAttribution;
  readonly inatId?: number;
  readonly gbifKey?: number;
}

// ============================================================================
// MEDIA LICENSE & METADATA EXTRACTION HELPERS
// ============================================================================

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isAllowedMediaUrl(rawUrl: string): boolean {
  if (!rawUrl || isPlaceholderImageUrl(rawUrl) || isNonRepresentativeDiagramUrl(rawUrl)) {
    return false;
  }
  if (isBundledLocalTaxonImageUrl(rawUrl)) {
    return true;
  }
  try {
    assertAllowedScientificMediaUrl(rawUrl);
    return true;
  } catch {
    return false;
  }
}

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

/**
 * Extracts a CC-licensed photo from an iNaturalist `default_photo` payload.
 * Returns `null` if `license_code` is null/empty (excluding All-Rights-Reserved)
 * or if the URL fails HTTPS + ALLOWED_SCIENTIFIC_MEDIA_HOSTS validation.
 */
export function extractInatLicensedPhoto(
  photoObj: unknown,
): { imageUrl: string; license: string; attribution: string; sourcePageUrl?: string } | null {
  if (!isRecord(photoObj)) return null;

  const rawLicense = photoObj.license_code;
  if (typeof rawLicense !== 'string' || rawLicense.trim().length === 0) {
    return null;
  }

  const mediumRaw = typeof photoObj.medium_url === 'string' ? photoObj.medium_url.trim() : '';
  const baseRaw = typeof photoObj.url === 'string' ? photoObj.url.trim() : '';
  const candidateUrl =
    mediumRaw || (baseRaw ? baseRaw.replace('square', 'medium') : '');

  if (!isAllowedMediaUrl(candidateUrl)) {
    return null;
  }

  const license = rawLicense.trim().toUpperCase();
  const rawAttribution =
    typeof photoObj.attribution === 'string' ? stripHtmlAndDecode(photoObj.attribution) : '';
  const attribution = rawAttribution || `iNaturalist (${license})`;

  const rawPageUrl =
    typeof photoObj.native_page_url === 'string' ? photoObj.native_page_url.trim() : '';
  const sourcePageUrl = rawPageUrl.startsWith('https://') ? rawPageUrl : undefined;

  return {
    imageUrl: candidateUrl,
    license,
    attribution,
    ...(sourcePageUrl ? { sourcePageUrl } : {}),
  };
}

/**
 * Extracts an open-licensed image + Artist + LicenseShortName from Wikimedia Commons `imageinfo`.
 */
export function extractWikimediaExtMetadata(
  imageInfo: unknown,
): { imageUrl: string; license: string; attribution: string } | null {
  if (!isRecord(imageInfo)) return null;

  const mime = typeof imageInfo.mime === 'string' ? imageInfo.mime.toLowerCase() : '';
  if (!mime.includes('jpeg') && !mime.includes('png') && !mime.includes('webp')) {
    return null;
  }

  const thumbUrl = typeof imageInfo.thumburl === 'string' ? imageInfo.thumburl.trim() : '';
  const origUrl = typeof imageInfo.url === 'string' ? imageInfo.url.trim() : '';
  const imageUrl = normalizeWikimediaThumbStepUrl(thumbUrl || origUrl);

  if (!isAllowedMediaUrl(imageUrl)) {
    return null;
  }

  const ext = isRecord(imageInfo.extmetadata) ? imageInfo.extmetadata : null;
  const artistField = ext && isRecord(ext.Artist) ? ext.Artist.value : undefined;
  const licenseField =
    ext && isRecord(ext.LicenseShortName) ? ext.LicenseShortName.value : undefined;

  const artistClean =
    typeof artistField === 'string' ? stripHtmlAndDecode(artistField) : '';
  const licenseClean =
    typeof licenseField === 'string' ? stripHtmlAndDecode(licenseField) : '';

  return {
    imageUrl,
    license: licenseClean || 'Wikimedia Commons',
    attribution: artistClean || 'Wikimedia Commons Contributor',
  };
}

function toInatMediaAttribution(photoObj: unknown): TaxonMediaAttribution | undefined {
  const parsed = extractInatLicensedPhoto(photoObj);
  if (!parsed) return undefined;
  return {
    imageUrl: parsed.imageUrl,
    source: 'iNaturalist',
    license: parsed.license,
    attribution: parsed.attribution,
    sourcePageUrl: parsed.sourcePageUrl,
    isSilhouette: false,
  };
}

// ============================================================================
// PURE MAPPING HELPERS
// ============================================================================

function formatTitleCase(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function mapKingdomToDomain(kingdom: string): DomainId {
  switch (kingdom.trim().toLowerCase()) {
    case 'animalia':
    case 'metazoa':
    case 'mammalia':
    case 'aves':
    case 'reptilia':
    case 'amphibia':
    case 'actinopterygii':
    case 'insecta':
    case 'arachnida':
    case 'mollusca':
      return 'ANIMAL';
    case 'plantae':
    case 'viridiplantae':
      return 'PLANT';
    case 'fungi':
      return 'FUNGI';
    case 'bacteria':
    case 'eubacteria':
      return 'BACTERIA';
    case 'archaea':
    case 'archaebacteria':
      return 'ARCHAEA';
    case 'chromista':
    case 'protozoa':
    case 'protista':
      return 'PROTIST';
    default:
      return 'ANIMAL';
  }
}

function mapRank(rankStr: string): TaxonRankId {
  switch (rankStr.trim().toUpperCase()) {
    case 'ROOT':
      return 'root';
    case 'DOMAIN':
      return 'domain';
    case 'SUPERGROUP':
      return 'supergroup';
    case 'KINGDOM':
      return 'kingdom';
    case 'PHYLUM':
      return 'phylum';
    case 'SUPERPHYLUM':
      return 'superphylum';
    case 'SUBPHYLUM':
      return 'subphylum';
    case 'SUPERDIVISION':
      return 'superdivision';
    case 'CLASS':
      return 'class';
    case 'SUPERCLASS':
      return 'superclass';
    case 'SUBCLASS':
      return 'subclass';
    case 'INFRACLASS':
      return 'infraclass';
    case 'MAGNORDER':
      return 'magnorder';
    case 'ORDER':
      return 'order';
    case 'SUPERORDER':
      return 'superorder';
    case 'SUBORDER':
      return 'suborder';
    case 'INFRAORDER':
      return 'infraorder';
    case 'PARVORDER':
      return 'parvorder';
    case 'FAMILY':
      return 'family';
    case 'SUPERFAMILY':
      return 'superfamily';
    case 'SUBFAMILY':
      return 'subfamily';
    case 'TRIBE':
      return 'tribe';
    case 'GENUS':
      return 'genus';
    case 'SPECIES':
      return 'species';
    case 'SUBSPECIES':
      return 'subspecies';
    default:
      return 'clade';
  }
}

function extractGbifExtinctStatus(item: GbifSpeciesPayload): boolean {
  if (item.extinct === true) return true;
  if (Array.isArray(item.threatStatuses)) {
    for (const st of item.threatStatuses) {
      const upper = st.trim().toUpperCase();
      if (upper === 'EXTINCT' || upper === 'EX') return true;
    }
  }
  if (Array.isArray(item.habitats)) {
    for (const hab of item.habitats) {
      const upper = hab.trim().toUpperCase();
      if (upper.includes('FOSSIL') || upper.includes('EXTINCT')) return true;
    }
  }
  return false;
}

function isAcceptableGbifRecord(item: GbifSpeciesPayload): boolean {
  const taxStatus = (item.taxonomicStatus ?? 'ACCEPTED').toUpperCase();
  if (taxStatus.includes('SYNONYM') || taxStatus === 'DOUBTFUL') return false;
  if (item.origin === 'AUTONYM' || item.origin === 'DENORMED_CLASSIFICATION') return false;
  if (item.nameType && item.nameType !== 'SCIENTIFIC') return false;
  if (Array.isArray(item.issues) && item.issues.includes('NAME_PARENT_MISMATCH')) return false;

  const cName = (item.canonicalName || item.scientificName || '').trim();
  if (!cName || isInvalidOrNonCladisticTaxonName(cName)) return false;
  return true;
}

function passesGenusBinomialConsistency(
  parentSciName: string,
  parentRank: TaxonRankId,
  childName: string,
  childRank: TaxonRankId,
  isSeed: boolean,
): boolean {
  if (isSeed) return true;
  if (parentRank === 'genus' && (childRank === 'species' || childRank === 'subspecies')) {
    const parentGenus = parentSciName.trim().toLowerCase();
    const childGenus = (childName.trim().toLowerCase().split(/\s+/)[0] ?? '').trim();
    return Boolean(parentGenus) && childGenus === parentGenus;
  }
  return true;
}

function formatAgeMaNumber(ageMa: number): string {
  if (ageMa >= 10) return ageMa.toFixed(1).replace(/\.0$/, '');
  if (ageMa >= 1) return ageMa.toFixed(2).replace(/\.?0+$/, '');
  return ageMa.toFixed(3).replace(/\.?0+$/, '');
}

function formatPbdbTemporalFields(
  pbdb: PbdbChildTaxonInfo | undefined,
): { extinctionTime: string; temporalRange: string } | null {
  if (!pbdb || !pbdb.isExtinct) return null;
  const { earlyAgeMa, lateAgeMa } = pbdb;
  if (earlyAgeMa !== null && lateAgeMa !== null && lateAgeMa > 0) {
    const earlyStr = formatAgeMaNumber(earlyAgeMa);
    const lateStr = formatAgeMaNumber(lateAgeMa);
    return {
      extinctionTime: `~${lateStr} Ma (Fossil record)`,
      temporalRange:
        earlyStr === lateStr ? `~${earlyStr} Ma` : `~${earlyStr} – ${lateStr} Ma`,
    };
  }
  if (earlyAgeMa !== null) {
    return {
      extinctionTime: 'Fossil record (Prehistoric)',
      temporalRange: `~${formatAgeMaNumber(earlyAgeMa)} Ma`,
    };
  }
  if (lateAgeMa !== null && lateAgeMa > 0) {
    return {
      extinctionTime: `~${formatAgeMaNumber(lateAgeMa)} Ma (Fossil record)`,
      temporalRange: `≤ ~${formatAgeMaNumber(lateAgeMa)} Ma (Fossil record)`,
    };
  }
  return {
    extinctionTime: 'Fossil record (Prehistoric)',
    temporalRange: 'Fossil record',
  };
}

function formatReadablePeriod(ageMa: number): string {
  const period = ageMaToGeologicalPeriod(ageMa);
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

function formatPbdbChildStratigraphy(
  pbdb: PbdbChildTaxonInfo | undefined,
): { geologicalPeriod: string; summary: string } | null {
  if (!pbdb || (pbdb.earlyAgeMa === null && !pbdb.earlyInterval)) {
    return null;
  }

  const earlyPeriod =
    pbdb.earlyAgeMa !== null ? formatReadablePeriod(pbdb.earlyAgeMa) : null;
  const latePeriod =
    pbdb.lateAgeMa !== null ? formatReadablePeriod(pbdb.lateAgeMa) : null;
  const periodBase =
    earlyPeriod &&
    latePeriod &&
    earlyPeriod !== latePeriod &&
    (pbdb.lateAgeMa ?? 0) > 0.012
      ? `${earlyPeriod} – ${latePeriod}`
      : (earlyPeriod ?? 'Prehistoric');

  const intervalParts: string[] = [];
  if (pbdb.earlyInterval) intervalParts.push(pbdb.earlyInterval);
  if (
    pbdb.lateInterval &&
    pbdb.lateInterval.toLowerCase() !== (pbdb.earlyInterval ?? '').toLowerCase()
  ) {
    intervalParts.push(pbdb.lateInterval);
  }
  const intervalLabel = intervalParts.join(' – ');
  const geologicalPeriod =
    intervalLabel &&
    intervalLabel.toLowerCase() !== periodBase.toLowerCase() &&
    !periodBase.toLowerCase().includes(intervalLabel.toLowerCase())
      ? `${periodBase} (${intervalLabel})`
      : periodBase;

  const temporal = formatPbdbTemporalFields(pbdb);
  const rangeSnippet =
    temporal && temporal.temporalRange !== 'Fossil record'
      ? ` (${temporal.temporalRange})`
      : '';
  const occSnippet =
    pbdb.occurrenceCount !== null && pbdb.occurrenceCount > 0
      ? ` • ${pbdb.occurrenceCount.toLocaleString('en-US')} PBDB ${
          pbdb.occurrenceCount === 1 ? 'occurrence' : 'occurrences'
        }`
      : '';

  return {
    geologicalPeriod,
    summary: `Fossil record from the ${geologicalPeriod}${rangeSnippet}${occSnippet}.`,
  };
}

function extractBestVernacularName(item: GbifSpeciesPayload, lowerQuery: string): string | null {
  const direct = item.vernacularName?.trim() ?? '';
  const array = item.vernacularNames;
  if (Array.isArray(array) && array.length > 0) {
    let englishMatchingQuery: string | null = null;
    let firstEnglish: string | null = null;
    let anyMatchingQuery: string | null = null;

    for (const vObj of array) {
      const name = vObj.vernacularName?.trim() ?? '';
      if (!name) continue;
      const lang = (vObj.language ?? '').toLowerCase();
      const isEng = lang === 'eng' || lang === 'en' || lang === '';
      const matchesQuery = name.toLowerCase().includes(lowerQuery);

      if (isEng && matchesQuery && englishMatchingQuery === null) {
        englishMatchingQuery = name;
      }
      if (isEng && firstEnglish === null) {
        firstEnglish = name;
      }
      if (matchesQuery && anyMatchingQuery === null) {
        anyMatchingQuery = name;
      }
    }
    const chosen = englishMatchingQuery ?? firstEnglish ?? anyMatchingQuery;
    if (chosen) {
      return formatTitleCase(chosen);
    }
  }
  return direct ? formatTitleCase(direct) : null;
}

function buildAncestryPathToLuca(
  domain: DomainId,
  hierarchy: readonly string[],
  targetId: string,
): string[] {
  const path: string[] = [];
  const joined = hierarchy.join(' ').toLowerCase();

  switch (domain) {
    case 'ANIMAL': {
      path.push(
        'luca',
        'cellular-organisms',
        'eukaryota',
        'amorphea',
        'opisthokonta',
        'holozoa',
        'metazoa',
      );

      const isCnidarianOrSponge =
        joined.includes('cnidaria') ||
        joined.includes('anthozoa') ||
        joined.includes('scyphozoa') ||
        joined.includes('hydrozoa') ||
        joined.includes('cubozoa') ||
        joined.includes('porifera') ||
        joined.includes('ctenophora');

      if (isCnidarianOrSponge) {
        if (
          joined.includes('cnidaria') ||
          joined.includes('anthozoa') ||
          joined.includes('scyphozoa') ||
          joined.includes('hydrozoa')
        ) {
          path.push('cnidaria');
        }
      } else {
        path.push('bilateria');

        const isSlothOrXenarthran =
          joined.includes('xenarthra') ||
          joined.includes('pilosa') ||
          joined.includes('folivora') ||
          joined.includes('cingulata') ||
          joined.includes('vermilingua') ||
          joined.includes('bradyp') ||
          joined.includes('choloep') ||
          joined.includes('megather') ||
          joined.includes('megalony') ||
          joined.includes('mylodon') ||
          joined.includes('nothrother') ||
          joined.includes('thalassocnus') ||
          joined.includes('sloth');

        const isMonotreme =
          joined.includes('monotremata') ||
          joined.includes('ornithorhynch') ||
          joined.includes('tachygloss');

        const isMarsupial =
          joined.includes('metatheria') ||
          joined.includes('marsupialia') ||
          joined.includes('diprotodontia') ||
          joined.includes('didelphimorphia') ||
          joined.includes('dasyuromorphia');

        const isMammal =
          isSlothOrXenarthran ||
          isMonotreme ||
          isMarsupial ||
          joined.includes('mammalia') ||
          joined.includes('theria') ||
          joined.includes('primates') ||
          joined.includes('carnivora') ||
          joined.includes('cetacea') ||
          joined.includes('artiodactyla') ||
          joined.includes('perissodactyla') ||
          joined.includes('chiroptera') ||
          joined.includes('rodentia') ||
          joined.includes('lagomorpha') ||
          joined.includes('proboscidea');

        const isBirdOrDino =
          joined.includes('aves') ||
          joined.includes('dinosauria') ||
          joined.includes('theropoda') ||
          joined.includes('ornithischia') ||
          joined.includes('sauropodomorpha') ||
          joined.includes('passeriformes') ||
          joined.includes('falconiformes') ||
          joined.includes('strigiformes') ||
          joined.includes('anseriformes') ||
          joined.includes('galliformes') ||
          joined.includes('sphenisciformes');

        const isNonAvianReptile =
          !isBirdOrDino &&
          (joined.includes('reptilia') ||
            joined.includes('sauropsida') ||
            joined.includes('squamata') ||
            joined.includes('testudines') ||
            joined.includes('crocodylia') ||
            joined.includes('sphenodontia') ||
            joined.includes('archosauria') ||
            joined.includes('pterosauria'));

        const isAmphibian =
          joined.includes('amphibia') ||
          joined.includes('anura') ||
          joined.includes('caudata') ||
          joined.includes('gymnophiona');

        const isRayFinnedFish =
          joined.includes('actinopterygii') ||
          joined.includes('teleostei') ||
          joined.includes('perciformes') ||
          joined.includes('cypriniformes') ||
          joined.includes('salmoniformes') ||
          joined.includes('anguilliformes') ||
          joined.includes('syngnathiformes');

        const isCartilaginousFish =
          joined.includes('chondrichthyes') ||
          joined.includes('elasmobranchii') ||
          joined.includes('selachii') ||
          joined.includes('batoidea') ||
          joined.includes('carcharhiniformes') ||
          joined.includes('lamniformes');

        const isLobeFinnedFish =
          joined.includes('actinistia') ||
          joined.includes('coelacanth') ||
          joined.includes('dipnoi') ||
          joined.includes('ceratodontiformes');

        const isChordate =
          isMammal ||
          isBirdOrDino ||
          isNonAvianReptile ||
          isAmphibian ||
          isRayFinnedFish ||
          isCartilaginousFish ||
          isLobeFinnedFish ||
          joined.includes('chordata') ||
          joined.includes('vertebrata');

        const isArthropodOrEcdysozoan =
          joined.includes('arthropoda') ||
          joined.includes('insecta') ||
          joined.includes('arachnida') ||
          joined.includes('crustacea') ||
          joined.includes('malacostraca') ||
          joined.includes('myriapoda') ||
          joined.includes('chilopoda') ||
          joined.includes('diplopoda') ||
          joined.includes('nematoda') ||
          joined.includes('tardigrada');

        const isMollusk =
          joined.includes('mollusca') ||
          joined.includes('cephalopoda') ||
          joined.includes('gastropoda') ||
          joined.includes('bivalvia') ||
          joined.includes('polyplacophora') ||
          joined.includes('octopoda') ||
          joined.includes('teuthida');

        const isOtherProtostome =
          joined.includes('annelida') ||
          joined.includes('platyhelminthes') ||
          joined.includes('rotifera') ||
          joined.includes('brachiopoda') ||
          joined.includes('bryozoa') ||
          joined.includes('nemertea');

        const isEchinodermOrHemichordate =
          joined.includes('echinodermata') ||
          joined.includes('asteroidea') ||
          joined.includes('echinoidea') ||
          joined.includes('holothuroidea') ||
          joined.includes('ophiuroidea') ||
          joined.includes('crinoidea') ||
          joined.includes('hemichordata');

        if (isChordate) {
          path.push('deuterostomia', 'chordata', 'vertebrata', 'gnathostomata');
          if (isCartilaginousFish) {
            path.push('chondrichthyes');
          } else if (isRayFinnedFish) {
            path.push('osteichthyes', 'actinopterygii');
          } else if (isLobeFinnedFish) {
            path.push('osteichthyes', 'sarcopterygii');
            if (joined.includes('actinistia') || joined.includes('coelacanth')) {
              path.push('actinistia');
            }
          } else if (isAmphibian) {
            path.push(
              'osteichthyes',
              'sarcopterygii',
              'tetrapodomorpha',
              'tetrapoda',
              'amphibia',
            );
          } else if (isMammal) {
            path.push(
              'osteichthyes',
              'sarcopterygii',
              'tetrapodomorpha',
              'tetrapoda',
              'amniota',
              'synapsida',
              'therapsida',
              'cynodontia',
              'mammalia',
            );
            if (isMonotreme) {
              path.push('monotremata');
            } else if (isMarsupial) {
              path.push('theria', 'metatheria');
            } else {
              path.push('theria', 'eutheria', 'placentalia');
              if (isSlothOrXenarthran) {
                path.push('xenarthra');
                if (joined.includes('cingulata')) {
                  path.push('cingulata');
                } else if (joined.includes('vermilingua')) {
                  path.push('pilosa', 'vermilingua');
                } else {
                  path.push('pilosa', 'folivora');
                  if (joined.includes('bradyp')) {
                    path.push('bradypodidae', 'bradypus');
                  } else if (joined.includes('choloep')) {
                    path.push('choloepodidae', 'choloepus');
                  } else if (
                    joined.includes('megather') ||
                    joined.includes('eremother') ||
                    joined.includes('thalassocnus')
                  ) {
                    path.push('megatheriidae');
                  } else if (joined.includes('megalony') || joined.includes('megalocnus')) {
                    path.push('megalonychidae');
                  }
                }
              } else if (
                joined.includes('proboscidea') ||
                joined.includes('afrotheria') ||
                joined.includes('sirenia')
              ) {
                path.push('afrotheria');
              } else {
                path.push('boreoeutheria');
                if (
                  joined.includes('primates') ||
                  joined.includes('rodentia') ||
                  joined.includes('lagomorpha') ||
                  joined.includes('euarchontoglires')
                ) {
                  path.push('euarchontoglires');
                  if (joined.includes('primates')) path.push('primates');
                  if (joined.includes('rodentia')) path.push('rodentia');
                } else if (
                  joined.includes('carnivora') ||
                  joined.includes('cetacea') ||
                  joined.includes('artiodactyla') ||
                  joined.includes('perissodactyla') ||
                  joined.includes('chiroptera') ||
                  joined.includes('laurasiatheria')
                ) {
                  path.push('laurasiatheria');
                }
              }
            }
          } else if (isBirdOrDino) {
            path.push(
              'osteichthyes',
              'sarcopterygii',
              'tetrapodomorpha',
              'tetrapoda',
              'amniota',
              'sauropsida',
              'archosauria',
              'dinosauria',
            );
            if (
              joined.includes('ornithischia') ||
              joined.includes('ceratops') ||
              joined.includes('stegosaur') ||
              joined.includes('ankylosaur') ||
              joined.includes('hadrosaur') ||
              joined.includes('iguanodon')
            ) {
              path.push('ornithischia');
            } else if (!joined.includes('sauropodomorpha') && !joined.includes('sauropoda')) {
              path.push('theropoda');
              const isNonCrownTheropod =
                joined.includes('archaeopteryx') ||
                joined.includes('archaeopteryg') ||
                joined.includes('tyrannosaur') ||
                joined.includes('velociraptor') ||
                joined.includes('dromaeosaur') ||
                joined.includes('allosaur') ||
                joined.includes('spinosaur') ||
                joined.includes('oviraptor') ||
                joined.includes('therizinosaur') ||
                joined.includes('ornithomim');
              const isCrownBird =
                !isNonCrownTheropod &&
                (joined.includes('aves') ||
                  joined.includes('passeriformes') ||
                  joined.includes('falconiformes') ||
                  joined.includes('strigiformes') ||
                  joined.includes('anseriformes') ||
                  joined.includes('galliformes') ||
                  joined.includes('sphenisciformes'));
              if (isCrownBird) {
                path.push('aves');
              }
            }
          } else if (isNonAvianReptile) {
            path.push(
              'osteichthyes',
              'sarcopterygii',
              'tetrapodomorpha',
              'tetrapoda',
              'amniota',
              'sauropsida',
            );
            if (
              joined.includes('archosauria') ||
              joined.includes('crocodylia') ||
              joined.includes('pterosauria')
            ) {
              path.push('archosauria');
            }
          }
        } else if (isArthropodOrEcdysozoan) {
          path.push('protostomia', 'ecdysozoa');
          if (!joined.includes('nematoda') && !joined.includes('tardigrada')) {
            path.push('arthropoda');
            if (joined.includes('insecta')) {
              path.push('pancrustacea', 'hexapoda', 'insecta');
            }
          }
        } else if (isMollusk) {
          path.push('protostomia', 'mollusca');
        } else if (isOtherProtostome) {
          path.push('protostomia');
        } else if (isEchinodermOrHemichordate) {
          path.push('deuterostomia');
        } else {
          path.push('protostomia');
        }
      }
      break;
    }
    case 'PLANT': {
      path.push('luca', 'cellular-organisms', 'eukaryota', 'archaeplastida', 'viridiplantae');
      const isAlgae = joined.includes('chlorophyta') || joined.includes('charophyta');
      const isBryophyte =
        joined.includes('bryophyta') ||
        joined.includes('marchantiophyta') ||
        joined.includes('anthocerotophyta');
      const isFernOrLycophyte =
        joined.includes('polypodiopsida') ||
        joined.includes('lycopodiopsida') ||
        joined.includes('pteridophyta');
      if (!isAlgae) {
        path.push('embryophyta');
        if (!isBryophyte) {
          path.push('tracheophyta');
          if (!isFernOrLycophyte) {
            path.push('spermatophyta');
            if (
              joined.includes('magnoliopsida') ||
              joined.includes('angiosperm') ||
              joined.includes('rosales') ||
              joined.includes('fabales') ||
              joined.includes('poales') ||
              joined.includes('asterales')
            ) {
              path.push('angiospermae');
            } else if (
              joined.includes('pinopsida') ||
              joined.includes('ginkgoopsida') ||
              joined.includes('cycadopsida') ||
              joined.includes('gymnosperm')
            ) {
              path.push('gymnospermae');
            }
          }
        }
      }
      break;
    }
    case 'FUNGI':
      path.push(
        'luca',
        'cellular-organisms',
        'eukaryota',
        'amorphea',
        'opisthokonta',
        'holomycota',
        'fungi',
      );
      break;
    case 'BACTERIA':
      path.push('luca', 'cellular-organisms', 'bacteria');
      break;
    case 'ARCHAEA':
      path.push('luca', 'cellular-organisms', 'archaea');
      break;
    case 'PROTIST':
    case 'ROOT':
      path.push('luca', 'cellular-organisms', 'eukaryota');
      break;
  }

  if (!path.includes(targetId)) {
    path.push(targetId);
  }
  return path;
}

function dedupeStrings(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function parseOptionalIntId(id: string, prefix: string, excludePrefix?: string): number | null {
  if (!id.startsWith(prefix)) return null;
  if (excludePrefix && id.startsWith(excludePrefix)) return null;
  const parsed = Number(id.slice(prefix.length));
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

// ============================================================================
// ONLINE TAXONOMY REPOSITORY SERVICE
// ============================================================================

export class OnlineTaxonomyService implements OnlineTaxonomyRepositoryContract {
  private readonly db: TaxonomyDatabaseInstance;
  private readonly dynamicCache = new Map<string, TaxonNode>();
  private readonly imageCache = new Map<string, TaxonMediaAttribution>();
  private readonly fullyResolvedIds = new Set<string>();

  constructor(db: TaxonomyDatabaseInstance = taxonomyDatabase) {
    this.db = db;
  }

  clearSessionCaches(): void {
    this.dynamicCache.clear();
    this.imageCache.clear();
    this.fullyResolvedIds.clear();
  }

  isFullyResolved(taxonId: string): boolean {
    const canonId = this.db.getTaxonById(taxonId)?.id ?? taxonId;
    return this.fullyResolvedIds.has(taxonId) || this.fullyResolvedIds.has(canonId);
  }

  private setDynamicCache(id: string, taxon: TaxonNode): void {
    if (this.dynamicCache.has(id)) {
      this.dynamicCache.delete(id);
    } else if (this.dynamicCache.size >= MAX_DYNAMIC_CACHE_ENTRIES) {
      const oldest = this.dynamicCache.keys().next().value;
      if (oldest !== undefined) this.dynamicCache.delete(oldest);
    }
    this.dynamicCache.set(id, taxon);
  }

  private setImageCache(sciKey: string, media: TaxonMediaAttribution): void {
    if (this.imageCache.has(sciKey)) {
      this.imageCache.delete(sciKey);
    } else if (this.imageCache.size >= MAX_IMAGE_CACHE_ENTRIES) {
      const oldest = this.imageCache.keys().next().value;
      if (oldest !== undefined) this.imageCache.delete(oldest);
    }
    this.imageCache.set(sciKey, media);
  }

  async searchOnlineSpecies(
    query: string,
    limit = 50,
    signal?: AbortSignal,
  ): Promise<readonly TaxonNode[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const encodedQuery = encodeURIComponent(cleanQuery);

    const [inatAutoRes, inatTaxaRes, gbifSearchRes, gbifSuggestRes] =
      await Promise.allSettled([
        this.queryINaturalistAutocomplete(encodedQuery, signal),
        this.queryINaturalistTaxaSearch(encodedQuery, signal),
        this.queryGbifFullTextSearch(encodedQuery, cleanQuery, signal),
        this.queryGbifSuggest(encodedQuery, signal),
      ]);

    const combined: TaxonNode[] = [
      ...(inatAutoRes.status === 'fulfilled' ? inatAutoRes.value : []),
      ...(inatTaxaRes.status === 'fulfilled' ? inatTaxaRes.value : []),
      ...(gbifSearchRes.status === 'fulfilled' ? gbifSearchRes.value : []),
      ...(gbifSuggestRes.status === 'fulfilled' ? gbifSuggestRes.value : []),
    ];

    const mergedBySciName = new Map<string, TaxonNode>();
    for (const taxon of combined) {
      const normSci = taxon.scientificName.trim().toLowerCase();
      if (!normSci) continue;

      const existing = mergedBySciName.get(normSci);
      if (!existing) {
        mergedBySciName.set(normSci, taxon);
      } else {
        mergedBySciName.set(normSci, {
          ...existing,
          commonName: existing.commonName ?? taxon.commonName,
          imageUrl: existing.imageUrl ?? taxon.imageUrl,
          media: existing.media ?? taxon.media,
          isExtinct: existing.isExtinct || taxon.isExtinct,
          extinctionTime: existing.extinctionTime ?? taxon.extinctionTime,
          parentId: existing.parentId ?? taxon.parentId,
          ancestorPathIds:
            existing.ancestorPathIds.length >= taxon.ancestorPathIds.length
              ? existing.ancestorPathIds
              : taxon.ancestorPathIds,
        });
      }
    }

    return this.db
      .rankAndSortResults(cleanQuery, Array.from(mergedBySciName.values()))
      .slice(0, limit);
  }

  private inferKnownParentId(
    scientificName: string,
    rank: TaxonRankId,
    rawParentId: number | null | undefined,
    isInat: boolean,
  ): string | null {
    if (rank === 'species' || rank === 'subspecies') {
      const parts = scientificName.trim().split(/\s+/);
      if (parts.length >= 2) {
        const parentSciName =
          rank === 'subspecies' && parts.length >= 3
            ? `${parts[0]} ${parts[1]}`
            : parts[0];
        const found = this.db.findTaxonByScientificName(parentSciName);
        if (found) return found.id;
      }
    }
    if (rawParentId && rawParentId > 0) {
      const candidateId = isInat ? `online-inat-${rawParentId}` : `online-${rawParentId}`;
      const existing = this.db.getTaxonById(candidateId);
      if (existing) return existing.id;
    }
    return null;
  }

  private mapInatSearchResults(results: readonly InatTaxonPayload[]): TaxonNode[] {
    const out: TaxonNode[] = [];
    for (const item of results) {
      const idNum = item.id ?? 0;
      const sciName = item.name?.trim() ?? '';
      if (!sciName || idNum <= 0 || isInvalidOrNonCladisticTaxonName(sciName)) continue;

      const preferredCommon = item.preferred_common_name?.trim() ?? '';
      const matchedTerm = item.matched_term?.trim() ?? '';
      const rawCommonName = preferredCommon
        ? formatTitleCase(preferredCommon)
        : matchedTerm && matchedTerm.toLowerCase() !== sciName.toLowerCase()
          ? formatTitleCase(matchedTerm)
          : null;
      const commonName = sanitizeVernacularCommonName(rawCommonName);

      const isExtinct = item.extinct === true;
      const rank = mapRank(item.rank ?? 'SPECIES');
      const iconicTaxon = item.iconic_taxon_name?.trim() || 'Animalia';
      const domain = mapKingdomToDomain(iconicTaxon);
      const media = toInatMediaAttribution(item.default_photo);
      const photoUrl = media?.imageUrl ?? null;
      if (media) {
        this.setImageCache(sciName.toLowerCase(), media);
      }

      const obsCount = item.observations_count ?? 0;
      const existingNode = this.db.findTaxonByScientificName(sciName);
      const nodeId = existingNode?.id ?? `online-inat-${idNum}`;
      const inferredParentId = this.inferKnownParentId(sciName, rank, item.parent_id, true);

      const hierarchyHints = [iconicTaxon, sciName, commonName].filter(
        (v): v is string => Boolean(v && v.trim()),
      );
      const baseAncestors = buildAncestryPathToLuca(domain, hierarchyHints, nodeId);
      if (inferredParentId && !baseAncestors.includes(inferredParentId)) {
        const targetIdx = baseAncestors.indexOf(nodeId);
        if (targetIdx >= 0) {
          baseAncestors.splice(targetIdx, 0, inferredParentId);
        } else {
          baseAncestors.push(inferredParentId, nodeId);
        }
      }

      const descParts = [`Online biodiversity record for ${sciName}`];
      if (commonName) descParts.push(`(${commonName})`);
      if (obsCount > 0) descParts.push(`• ${obsCount} global observations`);
      const description = `${descParts.join(' ')}. Select to load full lineage to LUCA, sibling clades, descendants, and Wikipedia summary.`;

      const node = this.db.normalizeTaxonExtinction(
        {
          id: nodeId,
          scientificName: sciName,
          commonName,
          domain,
          rank,
          isExtinct,
          extinctionTime: isExtinct ? 'Fossil record (Prehistoric / Holocene)' : null,
          temporalRange: isExtinct ? 'Fossil record' : 'Extant (Living)',
          geologicalPeriod: isExtinct ? 'Prehistoric to Holocene' : 'Holocene (Present)',
          synapomorphy:
            'Taxonomic lineage from global biodiversity databases (iNaturalist & GBIF)',
          description,
          habitat: 'Global biosphere',
          dietOrMetabolism: 'Heterotrophic / Autotrophic',
          imageUrl: photoUrl,
          ...(media ? { media } : {}),
          parentId: inferredParentId,
          childrenIds: [],
          ancestorPathIds: baseAncestors,
          fossilOrDiscoveryLocation: null,
        },
        hierarchyHints,
      );
      out.push(node);
    }
    return out;
  }

  private async queryINaturalistAutocomplete(
    encodedQuery: string,
    signal?: AbortSignal,
  ): Promise<TaxonNode[]> {
    try {
      const url = `https://api.inaturalist.org/v1/taxa/autocomplete?q=${encodedQuery}&per_page=30`;
      const { data } = await auditedScientificFetch<InatTaxaResponse>(
        'iNaturalist',
        url,
        'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
        signal ? { signal } : undefined,
      );
      return this.mapInatSearchResults(data.results ?? []);
    } catch {
      return [];
    }
  }

  private async queryINaturalistTaxaSearch(
    encodedQuery: string,
    signal?: AbortSignal,
  ): Promise<TaxonNode[]> {
    try {
      const url = `https://api.inaturalist.org/v1/taxa?q=${encodedQuery}&per_page=25`;
      const { data } = await auditedScientificFetch<InatTaxaResponse>(
        'iNaturalist',
        url,
        'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
        signal ? { signal } : undefined,
      );
      return this.mapInatSearchResults(data.results ?? []);
    } catch {
      return [];
    }
  }

  private mapGbifSearchItems(
    items: readonly GbifSpeciesPayload[],
    lowerQuery: string,
    descriptionText: string,
  ): TaxonNode[] {
    const out: TaxonNode[] = [];
    for (const item of items) {
      const key = item.key ?? 0;
      const canonicalName = (item.canonicalName || item.scientificName || '').trim();
      if (!canonicalName || key <= 0 || !isAcceptableGbifRecord(item)) continue;

      const kingdom = item.kingdom ?? '';
      const phylum = item.phylum ?? '';
      const clazz = item.class ?? '';
      const order = item.order ?? '';
      const family = item.family ?? '';
      const genus = item.genus ?? '';
      const parentName = item.parent ?? '';
      const parentKey = item.parentKey ?? 0;

      const domain = mapKingdomToDomain(kingdom);
      const rank = mapRank(item.rank ?? 'SPECIES');
      const isExtinct = extractGbifExtinctStatus(item);
      const vernacular = sanitizeVernacularCommonName(
        extractBestVernacularName(item, lowerQuery),
      );

      const existingNode = this.db.findTaxonByScientificName(canonicalName);
      const nodeId = existingNode?.id ?? `online-${key}`;
      const hierarchy = [kingdom, phylum, clazz, order, family, genus, parentName, canonicalName].filter(
        (s) => s.trim().length > 0,
      );

      let inferredParentId: string | null = null;
      if (parentName && parentName.toLowerCase() !== canonicalName.toLowerCase()) {
        inferredParentId =
          this.db.findTaxonByScientificName(parentName)?.id ??
          (parentKey > 0 ? `online-${parentKey}` : null);
      } else {
        inferredParentId = this.inferKnownParentId(canonicalName, rank, parentKey, false);
      }

      const node = this.db.normalizeTaxonExtinction(
        {
          id: nodeId,
          scientificName: canonicalName,
          commonName: vernacular,
          domain,
          rank,
          isExtinct,
          extinctionTime: isExtinct ? 'Fossil record (Prehistoric)' : null,
          temporalRange: isExtinct ? 'Fossil record' : 'Extant (Living)',
          geologicalPeriod: isExtinct ? 'Prehistoric / Deep Time' : 'Holocene (Present)',
          synapomorphy:
            'Biological classification from Global Biodiversity Information Facility (GBIF)',
          description: descriptionText,
          habitat: 'Global',
          dietOrMetabolism: 'Heterotrophic / Autotrophic',
          imageUrl: null,
          parentId: inferredParentId,
          childrenIds: [],
          ancestorPathIds: buildAncestryPathToLuca(domain, hierarchy, nodeId),
          fossilOrDiscoveryLocation: null,
        },
        hierarchy,
      );
      out.push(node);
    }
    return out;
  }

  private async queryGbifFullTextSearch(
    encodedQuery: string,
    rawQuery: string,
    signal?: AbortSignal,
  ): Promise<TaxonNode[]> {
    try {
      const url = `https://api.gbif.org/v1/species/search?q=${encodedQuery}&datasetKey=${GBIF_BACKBONE_DATASET}&status=ACCEPTED&limit=40`;
      const { data } = await auditedScientificFetch<GbifSearchResponse>(
        'GBIF',
        url,
        'CC0 1.0 (GBIF Backbone Taxonomy)',
        signal ? { signal } : undefined,
      );
      return this.mapGbifSearchItems(
        data.results ?? [],
        rawQuery.toLowerCase(),
        'Online record from GBIF Backbone Taxonomy. Selecting loads full lineage to LUCA, sibling clades, descendants, and Wikipedia summaries.',
      );
    } catch {
      return [];
    }
  }

  private async queryGbifSuggest(
    encodedQuery: string,
    signal?: AbortSignal,
  ): Promise<TaxonNode[]> {
    try {
      const url = `https://api.gbif.org/v1/species/suggest?q=${encodedQuery}&limit=20`;
      const { data } = await auditedScientificFetch<GbifSpeciesPayload[]>(
        'GBIF',
        url,
        'CC0 1.0 (GBIF Backbone Taxonomy)',
        signal ? { signal } : undefined,
      );
      return this.mapGbifSearchItems(
        Array.isArray(data) ? data : [],
        '',
        'Online record from GBIF. Selecting loads full lineage to LUCA, sibling clades, descendants, and Wikipedia summaries.',
      );
    } catch {
      return [];
    }
  }

  async resolveTaxonDetails(
    taxon: TaxonNode,
    signal?: AbortSignal,
  ): Promise<OnlineTaxonResolutionResult> {
    if (this.isFullyResolved(taxon.id)) {
      const existing =
        this.db.getTaxonById(taxon.id) ?? this.dynamicCache.get(taxon.id) ?? taxon;
      return {
        resolvedTaxon: existing,
        absorbedTaxa: [],
        media: existing.media ?? null,
      };
    }

    const isSeedNode =
      this.db.findSeedByScientificName(taxon.scientificName)?.id === taxon.id;

    const scientificName = taxon.scientificName;
    let commonName = isSeedNode
      ? taxon.commonName
      : sanitizeVernacularCommonName(taxon.commonName);
    let domain = taxon.domain;
    let rank = taxon.rank;
    let isExtinct = taxon.isExtinct;
    let extinctionTime = taxon.extinctionTime;
    let description = taxon.description;
    let media: TaxonMediaAttribution | undefined =
      taxon.media && !isPlaceholderImageUrl(taxon.media.imageUrl)
        ? taxon.media
        : undefined;
    let imageUrl =
      taxon.imageUrl && !isPlaceholderImageUrl(taxon.imageUrl) ? taxon.imageUrl : null;

    let inatId = parseOptionalIntId(taxon.id, 'online-inat-');
    let gbifKey = parseOptionalIntId(taxon.id, 'online-', 'online-inat-');
    let parentInatId: number | null = null;
    let parentGbifKey: number | null = null;

    const inatAncestors: RawAncestorInfo[] = [];
    const gbifAncestors: RawAncestorInfo[] = [];
    const rawDescendants = new Map<string, TaxonNode>();
    const rawSiblings = new Map<string, TaxonNode>();
    const inatAcceptedDescNames = new Set<string>();
    const inatAcceptedSibNames = new Set<string>();

    // 1. Resolve primary taxon record on iNaturalist, GBIF, & Wikipedia in parallel
    const [inatRes, gbifRes, wikiRes] = await Promise.allSettled([
      inatId !== null
        ? this.fetchINatTaxonJson(inatId, signal)
        : this.findExactINatTaxonByName(scientificName, signal),
      gbifKey !== null
        ? this.fetchGbifSpeciesJson(gbifKey, signal)
        : this.findGbifSpeciesByName(scientificName, signal),
      this.fetchWikipediaSummaryWithFallback(scientificName, commonName, signal),
    ]);

    const inatObj = inatRes.status === 'fulfilled' ? inatRes.value : null;
    const gbifObj = gbifRes.status === 'fulfilled' ? gbifRes.value : null;
    const wikiObj = wikiRes.status === 'fulfilled' ? wikiRes.value : null;

    if (inatObj) {
      if (inatObj.id && inatObj.id > 0) inatId = inatObj.id;
      if (inatObj.parent_id && inatObj.parent_id > 0) parentInatId = inatObj.parent_id;

      const prefCommon = inatObj.preferred_common_name?.trim() ?? '';
      if (prefCommon && !commonName) {
        commonName = formatTitleCase(prefCommon);
      }

      const photoMedia = toInatMediaAttribution(inatObj.default_photo);
      if (photoMedia) {
        this.setImageCache(scientificName.toLowerCase(), photoMedia);
        if (!imageUrl) {
          imageUrl = photoMedia.imageUrl;
          media = photoMedia;
        }
      }

      if (!isSeedNode) {
        if (inatObj.extinct === true) {
          isExtinct = true;
          if (!extinctionTime) extinctionTime = 'Fossil record (Prehistoric)';
        }
        const iconic = inatObj.iconic_taxon_name?.trim() ?? '';
        if (iconic) {
          domain = mapKingdomToDomain(iconic);
        }
      }

      let ancestorsArr = inatObj.ancestors ?? null;
      if (!ancestorsArr && Array.isArray(inatObj.ancestor_ids) && inatObj.ancestor_ids.length > 0) {
        const idsToFetch = inatObj.ancestor_ids.filter(
          (aId) => aId > 0 && aId !== inatId,
        );
        if (idsToFetch.length > 0) {
          ancestorsArr = await this.fetchINatBatchTaxa(idsToFetch, signal);
        }
      }

      if (ancestorsArr) {
        for (const anc of ancestorsArr) {
          const ancIdNum = anc.id ?? 0;
          const ancName = anc.name?.trim() ?? '';
          if (
            !ancName ||
            ancIdNum <= 0 ||
            ancName.toLowerCase() === scientificName.toLowerCase()
          ) {
            continue;
          }
          const ancCommon = anc.preferred_common_name?.trim()
            ? formatTitleCase(anc.preferred_common_name)
            : null;
          const ancRank = mapRank(anc.rank ?? 'CLADE');
          const ancExtinctExplicit = anc.extinct === true;
          const ancMedia = toInatMediaAttribution(anc.default_photo);
          if (ancMedia) {
            this.setImageCache(ancName.toLowerCase(), ancMedia);
          }
          const existing = this.db.findTaxonByScientificName(ancName);
          const inferredAncExtinct =
            existing?.isExtinct ??
            this.db.inferIsExtinct({
              scientificName: ancName,
              commonName: ancCommon,
              explicitExtinct: ancExtinctExplicit,
            });
          inatAncestors.push({
            id: existing?.id ?? `online-inat-${ancIdNum}`,
            scientificName: ancName,
            commonName: existing?.commonName ?? ancCommon,
            rank: existing?.rank ?? ancRank,
            isExtinct: inferredAncExtinct,
            imageUrl: existing?.imageUrl ?? ancMedia?.imageUrl ?? null,
            media: existing?.media ?? ancMedia,
            inatId: ancIdNum,
          });
        }
        if (parentInatId === null && inatAncestors.length > 0) {
          parentInatId = inatAncestors[inatAncestors.length - 1]?.inatId ?? null;
        }
      }

      if (
        rank !== 'species' &&
        rank !== 'subspecies' &&
        Array.isArray(inatObj.children)
      ) {
        this.parseINatTaxaArray(
          inatObj.children,
          domain,
          taxon.id,
          scientificName,
          rank,
          isExtinct && taxon.id !== 'luca',
          false,
          rawDescendants,
          scientificName,
          null,
          inatAcceptedDescNames,
        );
      }
    }

    if (gbifObj) {
      const foundKey = gbifObj.key ?? gbifObj.usageKey ?? 0;
      if (foundKey > 0) gbifKey = foundKey;
      const pKey = gbifObj.parentKey ?? 0;
      if (pKey > 0) parentGbifKey = pKey;

      const gbifKingdom = gbifObj.kingdom?.trim() ?? '';
      if (gbifKingdom && !isSeedNode) {
        domain = mapKingdomToDomain(gbifKingdom);
      }
      if (!isSeedNode) {
        if (gbifObj.rank) rank = mapRank(gbifObj.rank);
        if (extractGbifExtinctStatus(gbifObj)) {
          isExtinct = true;
          if (!extinctionTime) extinctionTime = 'Fossil record (Prehistoric)';
        }
      }

      const gbifRanks: ReadonlyArray<
        readonly [keyof GbifSpeciesPayload, keyof GbifSpeciesPayload, TaxonRankId]
      > = [
        ['kingdom', 'kingdomKey', 'kingdom'],
        ['phylum', 'phylumKey', 'phylum'],
        ['class', 'classKey', 'class'],
        ['order', 'orderKey', 'order'],
        ['family', 'familyKey', 'family'],
        ['genus', 'genusKey', 'genus'],
      ];

      for (const [nameField, keyField, rType] of gbifRanks) {
        const rawName = gbifObj[nameField];
        const rawKey = gbifObj[keyField];
        const rName = typeof rawName === 'string' ? rawName.trim() : '';
        const rKey = typeof rawKey === 'number' ? rawKey : 0;
        if (
          rName &&
          rName.toLowerCase() !== scientificName.toLowerCase() &&
          rKey > 0
        ) {
          const existing = this.db.findTaxonByScientificName(rName);
          const inferredAncExtinct =
            existing?.isExtinct ??
            this.db.inferIsExtinct({
              scientificName: rName,
              explicitExtinct: false,
            });
          gbifAncestors.push({
            id: existing?.id ?? `online-${rKey}`,
            scientificName: rName,
            commonName: existing?.commonName ?? null,
            rank: existing?.rank ?? rType,
            isExtinct: inferredAncExtinct,
            imageUrl: existing?.imageUrl ?? null,
            media: existing?.media,
            gbifKey: rKey,
          });
        }
      }

      const parentName = gbifObj.parent?.trim() ?? '';
      if (
        parentName &&
        parentName.toLowerCase() !== scientificName.toLowerCase() &&
        parentGbifKey !== null &&
        !gbifAncestors.some((a) => a.scientificName.toLowerCase() === parentName.toLowerCase())
      ) {
        const existing = this.db.findTaxonByScientificName(parentName);
        const inferredParentExtinct =
          existing?.isExtinct ??
          this.db.inferIsExtinct({
            scientificName: parentName,
            explicitExtinct: false,
          });
        gbifAncestors.push({
          id: existing?.id ?? `online-${parentGbifKey}`,
          scientificName: parentName,
          commonName: existing?.commonName ?? null,
          rank: existing?.rank ?? 'clade',
          isExtinct: inferredParentExtinct,
          imageUrl: existing?.imageUrl ?? null,
          media: existing?.media,
          gbifKey: parentGbifKey,
        });
      }
    }

    if (wikiObj) {
      const thumbSrc = wikiObj.thumbnail?.source;
      const origSrc = wikiObj.originalimage?.source;
      const bestImg =
        [thumbSrc, origSrc].find(
          (src): src is string =>
            typeof src === 'string' && isAllowedMediaUrl(src),
        ) ?? null;

      if (bestImg) {
        const wikiMedia: TaxonMediaAttribution = {
          imageUrl: bestImg,
          source: 'Wikipedia',
          license: 'CC BY-SA / Public Domain (Wikimedia Commons)',
          attribution: `Wikipedia / Wikimedia Commons (${wikiObj.title || scientificName})`,
          sourcePageUrl: wikiObj.content_urls?.desktop?.page,
          isSilhouette: false,
        };
        this.setImageCache(scientificName.toLowerCase(), wikiMedia);
        if (!isSeedNode || !imageUrl) {
          imageUrl = bestImg;
          media = wikiMedia;
        }
      }

      if (!isSeedNode) {
        const wikiExtract = wikiObj.extract?.trim() ?? '';
        if (wikiExtract) description = wikiExtract;
        const wikiDesc = wikiObj.description?.trim() ?? '';
        if (
          this.db.inferIsExtinct({
            scientificName,
            commonName: wikiDesc || commonName,
            explicitExtinct: isExtinct,
            description: wikiExtract,
          })
        ) {
          isExtinct = true;
          const lowerExtract = wikiExtract.toLowerCase();
          const extMatch =
            lowerExtract.match(/extinct (around|in|about|during) ([^.,;\n]+)/) ??
            lowerExtract.match(/lived (in|during) the ([^.,;\n]+)/);
          if (extMatch?.[0]) {
            extinctionTime = extMatch[0].charAt(0).toUpperCase() + extMatch[0].slice(1);
          } else if (!extinctionTime) {
            extinctionTime = 'Prehistoric extinction';
          }
        }
      }
    }

    // 2. Build unified ancestor chain from LUCA down to immediate parent
    const chosenAncestors: RawAncestorInfo[] = (() => {
      if (inatAncestors.length === 0) return gbifAncestors;
      const gbifBySci = new Map<string, RawAncestorInfo>();
      for (const g of gbifAncestors) {
        gbifBySci.set(g.scientificName.toLowerCase(), g);
      }
      const merged: RawAncestorInfo[] = inatAncestors.map((inatAnc) => {
        const match = gbifBySci.get(inatAnc.scientificName.toLowerCase());
        return match
          ? {
              ...inatAnc,
              isExtinct: inatAnc.isExtinct || match.isExtinct,
              gbifKey: match.gbifKey,
            }
          : inatAnc;
      });
      for (const gbifAnc of gbifAncestors) {
        if (
          !merged.some(
            (m) => m.scientificName.toLowerCase() === gbifAnc.scientificName.toLowerCase(),
          )
        ) {
          merged.push(gbifAnc);
        }
      }
      return merged;
    })();

    const hierarchyNames = [
      ...chosenAncestors.map((a) => a.scientificName),
      scientificName,
      ...(commonName ? [commonName] : []),
    ];

    if (!isSeedNode) {
      isExtinct = this.db.inferIsExtinct({
        scientificName,
        commonName,
        explicitExtinct: isExtinct,
        parentId: taxon.parentId,
        ancestorPathIds: taxon.ancestorPathIds,
        hierarchyNames,
        description,
      });
    }

    const baseSeedPath =
      isSeedNode && taxon.ancestorPathIds.length > 0
        ? taxon.ancestorPathIds.slice(0, -1)
        : buildAncestryPathToLuca(domain, hierarchyNames, taxon.id).slice(0, -1);

    const runningPathIds = [...baseSeedPath];
    const ancestorTaxonNodes: TaxonNode[] = [];
    const targetGenus = scientificName.trim().split(/\s+/)[0]?.toLowerCase() ?? '';

    for (const ancInfo of chosenAncestors) {
      const seedMatch = this.db.findSeedByScientificName(ancInfo.scientificName);
      const ancId = seedMatch?.id ?? ancInfo.id;
      let prevParentId: string | null = null;
      for (let idx = runningPathIds.length - 1; idx >= 0; idx -= 1) {
        if (runningPathIds[idx] !== ancId) {
          prevParentId = runningPathIds[idx] ?? null;
          break;
        }
      }

      if (!runningPathIds.includes(ancId)) {
        runningPathIds.push(ancId);
      }

      if (!seedMatch) {
        const ancPath = [...runningPathIds];
        const existingAbsorbed = this.db.getTaxonById(ancId);
        const isSameGenusAsExtinctTarget =
          isExtinct &&
          ancInfo.rank === 'genus' &&
          targetGenus === ancInfo.scientificName.trim().toLowerCase();

        const ancExtinct =
          ancInfo.isExtinct ||
          existingAbsorbed?.isExtinct === true ||
          this.db.inferIsExtinct({
            scientificName: ancInfo.scientificName,
            commonName: ancInfo.commonName ?? existingAbsorbed?.commonName,
            explicitExtinct: isSameGenusAsExtinctTarget,
            parentId: prevParentId,
            ancestorPathIds: ancPath,
          });

        const ancMedia = ancInfo.media ?? existingAbsorbed?.media;
        const ancImageUrl = ancInfo.imageUrl ?? existingAbsorbed?.imageUrl ?? null;

        const ancNode = this.db.normalizeTaxonExtinction({
          id: ancId,
          scientificName: ancInfo.scientificName,
          commonName: ancInfo.commonName ?? existingAbsorbed?.commonName ?? null,
          domain,
          rank: ancInfo.rank,
          isExtinct: ancExtinct,
          extinctionTime: ancExtinct
            ? existingAbsorbed?.extinctionTime ?? extinctionTime ?? null
            : null,
          temporalRange: ancExtinct ? 'Fossil record' : 'Extant (Living)',
          geologicalPeriod: ancExtinct ? 'Prehistoric' : 'Holocene (Present)',
          synapomorphy:
            existingAbsorbed?.synapomorphy ??
            `Ancestral ${getRankLabel(ancInfo.rank).toLowerCase()} clade uniting ${ancInfo.commonName ?? ancInfo.scientificName}`,
          description:
            existingAbsorbed?.description ??
            `Ancestral clade in the lineage leading to ${scientificName}.`,
          habitat: existingAbsorbed?.habitat ?? 'Global biosphere',
          dietOrMetabolism: existingAbsorbed?.dietOrMetabolism ?? 'Heterotrophic / Autotrophic',
          imageUrl: ancImageUrl,
          ...(ancMedia ? { media: ancMedia } : {}),
          parentId: prevParentId,
          childrenIds: existingAbsorbed?.childrenIds ?? [],
          ancestorPathIds: ancPath,
          fossilOrDiscoveryLocation: existingAbsorbed?.fossilOrDiscoveryLocation ?? null,
        });
        ancestorTaxonNodes.push(ancNode);
      }
    }

    const seedHasCoarseBridgeParent =
      isSeedNode &&
      taxon.parentId !== null &&
      COARSE_BRIDGE_PARENT_IDS.has(taxon.parentId) &&
      runningPathIds.length > 0 &&
      runningPathIds[runningPathIds.length - 1] !== taxon.parentId;

    const resolvedParentId: string | null =
      isSeedNode && taxon.parentId !== null && !seedHasCoarseBridgeParent
        ? taxon.parentId
        : runningPathIds.length > 0
          ? (runningPathIds[runningPathIds.length - 1] ?? null)
          : taxon.parentId;

    const parentAncestorPath: string[] = resolvedParentId
      ? (() => {
          const idx = runningPathIds.indexOf(resolvedParentId);
          return idx >= 0
            ? runningPathIds.slice(0, idx + 1)
            : [...runningPathIds, resolvedParentId];
        })()
      : runningPathIds;

    const lastChosenAncName = chosenAncestors[chosenAncestors.length - 1]?.scientificName;
    const parentSciName =
      isSeedNode && !seedHasCoarseBridgeParent && resolvedParentId
        ? (this.db.getTaxonById(resolvedParentId)?.scientificName ??
          lastChosenAncName ??
          'parent clade')
        : (lastChosenAncName ??
          (resolvedParentId ? this.db.getTaxonById(resolvedParentId)?.scientificName : undefined) ??
          'parent clade');

    const finalTaxonAncestorPath =
      isSeedNode && taxon.ancestorPathIds.length > 0 && !seedHasCoarseBridgeParent
        ? taxon.ancestorPathIds
        : dedupeStrings([...runningPathIds, taxon.id]);

    const onlineParentMatchesResolvedParent =
      lastChosenAncName?.toLowerCase() === parentSciName.toLowerCase();

    const parentIsExtinctClade =
      resolvedParentId !== null &&
      resolvedParentId !== 'luca' &&
      (this.db.getTaxonById(resolvedParentId)?.isExtinct === true ||
        ancestorTaxonNodes.some((a) => a.id === resolvedParentId && a.isExtinct) ||
        this.db.inferIsExtinct({
          scientificName: parentSciName,
          parentId: resolvedParentId,
        }));

    const isTerminalSpeciesRank = rank === 'species' || rank === 'subspecies';
    const resolvedParentNode = resolvedParentId
      ? (this.db.getTaxonById(resolvedParentId) ??
        ancestorTaxonNodes.find((a) => a.id === resolvedParentId) ??
        null)
      : null;
    const parentRank: TaxonRankId = resolvedParentNode?.rank ?? 'clade';

    // 3. Fetch Descendants & Siblings in parallel (iNaturalist + GBIF Backbone Search + PBDB)
    const [
      inatDescRes,
      gbifDescRes,
      pbdbDescRes,
      inatSibRes,
      gbifSibRes,
      pbdbSibRes,
    ] = await Promise.allSettled([
      (async (): Promise<InatTaxonPayload[] | null> => {
        if (isTerminalSpeciesRank) return null;
        if (rawDescendants.size === 0 && inatId !== null) {
          const direct = await this.fetchINatChildrenList(inatId, signal);
          if (direct && direct.length > 0) return direct;
          return this.fetchINatDescendantSpeciesOrGenera(inatId, signal);
        }
        return null;
      })(),
      !isTerminalSpeciesRank && gbifKey !== null
        ? this.fetchGbifChildrenList(gbifKey, signal)
        : Promise.resolve(null),
      !isTerminalSpeciesRank
        ? this.fetchPbdbChildrenSummary(scientificName, signal)
        : Promise.resolve(null),
      (async (): Promise<InatTaxonPayload[] | null> => {
        if (!resolvedParentId) return null;
        let effectiveParentInatId: number | null = onlineParentMatchesResolvedParent
          ? parentInatId
          : null;
        if (effectiveParentInatId === null && parentSciName !== 'parent clade') {
          const found = await this.findExactINatTaxonByName(parentSciName, signal);
          if (found?.id && found.id > 0) effectiveParentInatId = found.id;
        }
        if (effectiveParentInatId === null) return null;
        const parentObj = await this.fetchINatTaxonJson(effectiveParentInatId, signal);
        if (parentObj?.children && parentObj.children.length > 0) {
          return parentObj.children;
        }
        return this.fetchINatChildrenList(effectiveParentInatId, signal);
      })(),
      (async (): Promise<GbifSpeciesPayload[] | null> => {
        if (!resolvedParentId) return null;
        let effectiveParentGbifKey: number | null = onlineParentMatchesResolvedParent
          ? parentGbifKey
          : null;
        if (effectiveParentGbifKey === null && parentSciName !== 'parent clade') {
          const found = await this.findGbifSpeciesByName(parentSciName, signal);
          const k = found?.key ?? found?.usageKey ?? 0;
          if (k > 0) effectiveParentGbifKey = k;
        }
        if (effectiveParentGbifKey === null) return null;
        return this.fetchGbifChildrenList(effectiveParentGbifKey, signal);
      })(),
      resolvedParentId
        ? this.fetchPbdbChildrenSummary(parentSciName, signal)
        : Promise.resolve(null),
    ]);

    const pbdbDescMap = pbdbDescRes.status === 'fulfilled' ? pbdbDescRes.value : null;
    const pbdbSibMap = pbdbSibRes.status === 'fulfilled' ? pbdbSibRes.value : null;

    if (!isTerminalSpeciesRank) {
      if (inatDescRes.status === 'fulfilled' && inatDescRes.value) {
        this.parseINatTaxaArray(
          inatDescRes.value,
          domain,
          taxon.id,
          scientificName,
          rank,
          isExtinct && taxon.id !== 'luca',
          false,
          rawDescendants,
          scientificName,
          pbdbDescMap,
          inatAcceptedDescNames,
        );
      }

      if (gbifDescRes.status === 'fulfilled' && gbifDescRes.value) {
        this.parseGbifTaxaArray(
          gbifDescRes.value,
          domain,
          taxon.id,
          scientificName,
          rank,
          isExtinct && taxon.id !== 'luca',
          false,
          rawDescendants,
          scientificName,
          pbdbDescMap,
          inatAcceptedDescNames,
        );
      }

      if (pbdbDescMap) {
        this.mergePbdbAcceptedFossilChildren(
          pbdbDescMap,
          domain,
          taxon.id,
          scientificName,
          rank,
          false,
          rawDescendants,
          scientificName,
        );
      }
    }

    if (resolvedParentId) {
      if (inatSibRes.status === 'fulfilled' && inatSibRes.value) {
        this.parseINatTaxaArray(
          inatSibRes.value,
          domain,
          resolvedParentId,
          parentSciName,
          parentRank,
          parentIsExtinctClade,
          true,
          rawSiblings,
          scientificName,
          pbdbSibMap,
          inatAcceptedSibNames,
        );
      }
      if (gbifSibRes.status === 'fulfilled' && gbifSibRes.value) {
        this.parseGbifTaxaArray(
          gbifSibRes.value,
          domain,
          resolvedParentId,
          parentSciName,
          parentRank,
          parentIsExtinctClade,
          true,
          rawSiblings,
          scientificName,
          pbdbSibMap,
          inatAcceptedSibNames,
        );
      }
      if (pbdbSibMap) {
        this.mergePbdbAcceptedFossilChildren(
          pbdbSibMap,
          domain,
          resolvedParentId,
          parentSciName,
          parentRank,
          true,
          rawSiblings,
          scientificName,
        );
      }
    }

    // 4. Finalize Descendants & Siblings with full ancestorPathIds & extinction inheritance
    const targetIsExtinctClade = isExtinct && taxon.id !== 'luca';
    const rawDescendantNodes: TaxonNode[] = isTerminalSpeciesRank
      ? []
      : Array.from(rawDescendants.values()).map((child) =>
          this.db.normalizeTaxonExtinction(
            {
              ...child,
              isExtinct: child.isExtinct || targetIsExtinctClade,
              extinctionTime: targetIsExtinctClade
                ? (child.extinctionTime ?? extinctionTime)
                : child.extinctionTime,
              parentId: taxon.id,
              ancestorPathIds: dedupeStrings([...finalTaxonAncestorPath, child.id]),
            },
            [...hierarchyNames, child.scientificName],
          ),
        );
    const descendantNodes =
      rawDescendantNodes.length > 0
        ? await this.enrichDescendantsFromWikipediaBatch(rawDescendantNodes, signal)
        : rawDescendantNodes;
    const seedChildrenForTaxon = isSeedNode
      ? (this.db.findSeedByScientificName(taxon.scientificName)?.childrenIds ?? [])
      : [];
    const descendantIds = isTerminalSpeciesRank
      ? dedupeStrings(seedChildrenForTaxon)
      : dedupeStrings([...taxon.childrenIds, ...descendantNodes.map((d) => d.id)]);

    const siblingNodes: TaxonNode[] = Array.from(rawSiblings.values()).map((sibling) =>
      this.db.normalizeTaxonExtinction({
        ...sibling,
        isExtinct: sibling.isExtinct || parentIsExtinctClade,
        parentId: resolvedParentId,
        ancestorPathIds: dedupeStrings([...parentAncestorPath, sibling.id]),
      }),
    );
    const siblingIds = siblingNodes.map((s) => s.id);

    // If primary taxon still lacks a representative image, borrow from a child or fetch multi-source
    if (!imageUrl) {
      const childWithMedia = descendantNodes.find((d) => Boolean(d.media || d.imageUrl));
      if (childWithMedia) {
        imageUrl = childWithMedia.imageUrl;
        media = childWithMedia.media;
      } else {
        const fetchedMedia = await this.fetchRepresentativeMediaByNames(
          scientificName,
          commonName,
          inatId,
          signal,
        );
        if (fetchedMedia) {
          media = fetchedMedia;
          imageUrl = fetchedMedia.imageUrl;
        }
      }
    }

    // Link each ancestor node's childrenIds to the next node in chain (and siblings on immediate parent)
    const updatedAncestorNodes: TaxonNode[] = ancestorTaxonNodes.map((ancNode) => {
      const idxInPath = runningPathIds.indexOf(ancNode.id);
      const nextInPath =
        idxInPath >= 0 && idxInPath < runningPathIds.length - 1
          ? runningPathIds[idxInPath + 1]
          : ancNode.id === resolvedParentId
            ? taxon.id
            : null;
      const extraChildren: string[] = [];
      if (nextInPath) extraChildren.push(nextInPath);
      if (ancNode.id === resolvedParentId) {
        extraChildren.push(taxon.id, ...siblingIds);
      }
      return {
        ...ancNode,
        childrenIds: dedupeStrings([...ancNode.childrenIds, ...extraChildren]),
      };
    });

    if (
      resolvedParentId &&
      !updatedAncestorNodes.some((a) => a.id === resolvedParentId)
    ) {
      const parentNode = this.db.getTaxonById(resolvedParentId);
      if (parentNode) {
        updatedAncestorNodes.push({
          ...parentNode,
          childrenIds: dedupeStrings([
            ...parentNode.childrenIds,
            taxon.id,
            ...siblingIds,
          ]),
        });
      }
    }

    const inatObservationCount =
      inatObj &&
      typeof inatObj.observations_count === 'number' &&
      Number.isFinite(inatObj.observations_count) &&
      inatObj.observations_count > 0
        ? inatObj.observations_count
        : undefined;
    const gbifDescendantCount =
      gbifObj &&
      typeof gbifObj.numDescendants === 'number' &&
      Number.isFinite(gbifObj.numDescendants) &&
      gbifObj.numDescendants > 0
        ? gbifObj.numDescendants
        : undefined;
    const gbifThreatStatuses =
      gbifObj && Array.isArray(gbifObj.threatStatuses)
        ? (() => {
            const list = gbifObj.threatStatuses
              .filter((s): s is string => typeof s === 'string')
              .map((s) => s.trim())
              .filter(Boolean);
            return list.length > 0 ? Array.from(new Set(list)) : undefined;
          })()
        : undefined;
    const gbifHabitats =
      gbifObj && Array.isArray(gbifObj.habitats)
        ? (() => {
            const list = gbifObj.habitats
              .filter((s): s is string => typeof s === 'string')
              .map((s) => s.trim())
              .filter(Boolean);
            return list.length > 0 ? Array.from(new Set(list)) : undefined;
          })()
        : undefined;
    const wikiExtractForEnrichment = wikiObj?.extract?.trim() || undefined;
    const wikiShortDescription = wikiObj?.description?.trim() || undefined;
    const rawWikiPageUrl = wikiObj?.content_urls?.desktop?.page?.trim();
    const wikipediaUrl =
      rawWikiPageUrl && rawWikiPageUrl.startsWith('https://en.wikipedia.org/')
        ? rawWikiPageUrl
        : undefined;

    const pbdbSelf = pbdbSibMap?.get(scientificName.toLowerCase()) ?? null;
    const validPbdbSelf = pbdbSelf && !pbdbSelf.isHardInvalid ? pbdbSelf : null;
    const parsedPbdbNo = validPbdbSelf ? Number.parseInt(validPbdbSelf.taxonNo, 10) : Number.NaN;
    const resolvedPbdbTaxonNo =
      taxon.pbdbTaxonNo ??
      (Number.isFinite(parsedPbdbNo) && parsedPbdbNo > 0 ? parsedPbdbNo : undefined);
    const pbdbOccurrenceCount =
      validPbdbSelf?.occurrenceCount && validPbdbSelf.occurrenceCount > 0
        ? validPbdbSelf.occurrenceCount
        : undefined;
    const pbdbEarlyInterval = validPbdbSelf?.earlyInterval ?? undefined;
    const pbdbLateInterval = validPbdbSelf?.lateInterval ?? undefined;
    let pbdbChildTaxaCount: number | undefined;
    if (pbdbDescMap) {
      let acceptedCount = 0;
      for (const info of pbdbDescMap.values()) {
        if (!info.isHardInvalid && !info.isSynonym) {
          acceptedCount += 1;
        }
      }
      if (acceptedCount > 0) {
        pbdbChildTaxaCount = acceptedCount;
      }
    }

    const enrichmentDraft: TaxonEnrichmentMetadata = {
      ...(wikiExtractForEnrichment !== undefined
        ? { wikiExtract: wikiExtractForEnrichment }
        : {}),
      ...(wikiShortDescription !== undefined ? { wikiShortDescription } : {}),
      ...(wikipediaUrl !== undefined ? { wikipediaUrl } : {}),
      ...(inatId !== null && inatId > 0 ? { inatId } : {}),
      ...(inatObservationCount !== undefined ? { inatObservationCount } : {}),
      ...(gbifKey !== null && gbifKey > 0 ? { gbifKey } : {}),
      ...(gbifDescendantCount !== undefined ? { gbifDescendantCount } : {}),
      ...(gbifThreatStatuses !== undefined ? { gbifThreatStatuses } : {}),
      ...(gbifHabitats !== undefined ? { gbifHabitats } : {}),
      ...(pbdbOccurrenceCount !== undefined ? { pbdbOccurrenceCount } : {}),
      ...(pbdbChildTaxaCount !== undefined ? { pbdbChildTaxaCount } : {}),
      ...(pbdbEarlyInterval !== undefined ? { pbdbEarlyInterval } : {}),
      ...(pbdbLateInterval !== undefined ? { pbdbLateInterval } : {}),
    };
    const hasEnrichment = Object.keys(enrichmentDraft).length > 0;

    const resolvedTaxon = this.db.normalizeTaxonExtinction(
      {
        ...taxon,
        scientificName,
        commonName,
        domain,
        rank,
        isExtinct,
        extinctionTime,
        description,
        imageUrl,
        ...(media ? { media } : {}),
        parentId: resolvedParentId,
        childrenIds: descendantIds,
        ancestorPathIds: finalTaxonAncestorPath,
        ...(resolvedPbdbTaxonNo !== undefined ? { pbdbTaxonNo: resolvedPbdbTaxonNo } : {}),
        ...(hasEnrichment ? { enrichment: enrichmentDraft } : {}),
      },
      hierarchyNames,
    );

    const allToCache: TaxonNode[] = [
      ...updatedAncestorNodes,
      ...siblingNodes,
      ...descendantNodes,
      resolvedTaxon,
    ];

    this.db.absorbTaxa(allToCache);
    if (media && imageUrl) {
      this.db.updateTaxonImage(resolvedTaxon.id, imageUrl, media);
    }

    const finalCached = this.db.getTaxonById(resolvedTaxon.id) ?? resolvedTaxon;
    this.setDynamicCache(taxon.id, finalCached);
    this.setDynamicCache(finalCached.id, finalCached);
    this.fullyResolvedIds.add(taxon.id);
    this.fullyResolvedIds.add(finalCached.id);

    return {
      resolvedTaxon: finalCached,
      absorbedTaxa: allToCache,
      media: finalCached.media ?? media ?? null,
    };
  }

  async fetchRepresentativeMedia(
    taxon: TaxonNode,
    signal?: AbortSignal,
  ): Promise<TaxonMediaAttribution | null> {
    if (
      taxon.media &&
      !taxon.media.isSilhouette &&
      isAllowedMediaUrl(taxon.media.imageUrl)
    ) {
      return taxon.media;
    }

    const sciKey = taxon.scientificName.trim().toLowerCase();
    if (!sciKey) return null;

    const cached = this.imageCache.get(sciKey);
    if (cached) {
      if (cached.imageUrl !== taxon.imageUrl) {
        this.db.updateTaxonImage(taxon.id, cached.imageUrl, cached);
      }
      return cached;
    }

    const inatId = parseOptionalIntId(taxon.id, 'online-inat-');
    let resolved = await this.fetchRepresentativeMediaByNames(
      taxon.scientificName,
      taxon.commonName,
      inatId,
      signal,
    );

    if (!resolved) {
      const childWithImg = this.db
        .getChildren(taxon.id)
        .find((c) => Boolean(c.media?.imageUrl || c.imageUrl));
      const fallbackNode = childWithImg ?? this.db.getParentTaxon(taxon.id);
      if (fallbackNode?.media && isAllowedMediaUrl(fallbackNode.media.imageUrl)) {
        resolved = fallbackNode.media;
      } else if (fallbackNode?.imageUrl && isAllowedMediaUrl(fallbackNode.imageUrl)) {
        resolved = {
          imageUrl: fallbackNode.imageUrl,
          source: 'WikimediaCommons',
          license: 'CC BY-SA / Public Domain (Wikimedia Commons)',
          attribution: `Wikimedia Commons (${fallbackNode.scientificName})`,
          isSilhouette: false,
        };
      }
    }

    if (resolved) {
      this.setImageCache(sciKey, resolved);
      this.db.updateTaxonImage(taxon.id, resolved.imageUrl, resolved);
    }
    return resolved;
  }

  async fetchOtolSyntheticMrca(
    taxonA: TaxonNode,
    taxonB: TaxonNode,
    signal?: AbortSignal,
  ): Promise<OnlineMrcaVerificationResult | null> {
    const res = await fetchOtolSyntheticMrcaGateway(taxonA, taxonB, signal);
    if (!res) return null;
    return {
      mrcaName: res.mrcaName,
      mrcaRank: res.mrcaRank,
      ottId: res.ottId,
      matchedLocalTaxonId: res.matchedLocalTaxonId ?? res.matchedLocalCladeId,
    };
  }

  // ============================================================================
  // MULTI-SOURCE MEDIA & TAXON HYDRATION HELPERS
  // ============================================================================

  private async fetchRepresentativeMediaByNames(
    scientificName: string,
    commonName: string | null,
    knownInatId: number | null,
    signal?: AbortSignal,
  ): Promise<TaxonMediaAttribution | null> {
    const sciKey = scientificName.trim().toLowerCase();
    const cached = this.imageCache.get(sciKey);
    if (cached) return cached;

    // 1. Wikipedia MediaWiki PageImages API (with redirects & origin=*)
    const wikiSci = await this.fetchWikipediaPageImage(scientificName, signal);
    if (wikiSci) {
      this.setImageCache(sciKey, wikiSci);
      return wikiSci;
    }

    if (commonName && commonName.trim()) {
      const cleanCommon = commonName.replace(/\(.*?\)/g, '').trim();
      if (cleanCommon) {
        const wikiCommon = await this.fetchWikipediaPageImage(cleanCommon, signal);
        if (wikiCommon) {
          this.setImageCache(sciKey, wikiCommon);
          return wikiCommon;
        }
      }
    }

    // 2. iNaturalist taxon photo or representative species photo (CC-licensed only)
    const inatMedia = await this.fetchINaturalistRepresentativePhoto(
      scientificName,
      knownInatId,
      signal,
    );
    if (inatMedia) {
      this.setImageCache(sciKey, inatMedia);
      return inatMedia;
    }

    // 3. Wikimedia Commons fallback search with extmetadata extraction
    const commonsMedia = await this.fetchWikimediaCommonsImage(scientificName, signal);
    if (commonsMedia) {
      this.setImageCache(sciKey, commonsMedia);
      return commonsMedia;
    }

    return null;
  }

  private async fetchWikipediaPageImage(
    title: string,
    signal?: AbortSignal,
  ): Promise<TaxonMediaAttribution | null> {
    try {
      const params = new URLSearchParams({
        action: 'query',
        titles: title.trim(),
        prop: 'pageimages',
        redirects: '1',
        piprop: 'original|thumbnail',
        pithumbsize: '500',
        format: 'json',
        origin: '*',
      });
      const url = `https://en.wikipedia.org/w/api.php?${params.toString()}`;
      const { data } = await auditedScientificFetch<MwPageImagesResponse>(
        'Wikipedia',
        url,
        'CC BY-SA / Public Domain (Wikimedia Commons)',
        signal ? { signal } : undefined,
      );
      const rawPages = data.query?.pages;
      if (!rawPages) return null;

      const pageEntries: Array<[string, MwPageImageItem]> = Array.isArray(rawPages)
        ? rawPages.map((p, idx) => [String(p.pageid ?? idx), p])
        : Object.entries(rawPages);

      for (const [pageKey, pageObj] of pageEntries) {
        if (pageKey === '-1') continue;
        const thumb = pageObj.thumbnail?.source;
        const orig = pageObj.original?.source;
        const candidate =
          [thumb, orig]
            .filter((s): s is string => typeof s === 'string')
            .map((s) => normalizeWikimediaThumbStepUrl(s))
            .find((s) => s.length > 0 && isAllowedMediaUrl(s)) ?? null;
        if (candidate) {
          const pageTitle = pageObj.title || title.trim();
          return {
            imageUrl: candidate,
            source: 'Wikipedia',
            license: 'CC BY-SA / Public Domain (Wikimedia Commons)',
            attribution: `Wikipedia / Wikimedia Commons (${pageTitle})`,
            sourcePageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle.replace(/ /g, '_'))}`,
            isSilhouette: false,
          };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchINaturalistRepresentativePhoto(
    scientificName: string,
    knownInatId: number | null,
    signal?: AbortSignal,
  ): Promise<TaxonMediaAttribution | null> {
    try {
      const taxonObj =
        knownInatId && knownInatId > 0
          ? await this.fetchINatTaxonJson(knownInatId, signal)
          : await this.findExactINatTaxonByName(scientificName, signal);

      const directMedia = toInatMediaAttribution(taxonObj?.default_photo);
      if (directMedia) return directMedia;

      const id = taxonObj?.id ?? knownInatId ?? 0;
      if (id > 0) {
        const speciesUrl = `https://api.inaturalist.org/v1/taxa?taxon_id=${id}&rank=species&per_page=5`;
        const { data } = await auditedScientificFetch<InatTaxaResponse>(
          'iNaturalist',
          speciesUrl,
          'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
          signal ? { signal } : undefined,
        );
        for (const sp of data.results ?? []) {
          const spMedia = toInatMediaAttribution(sp.default_photo);
          if (spMedia) return spMedia;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchWikimediaCommonsImage(
    query: string,
    signal?: AbortSignal,
  ): Promise<TaxonMediaAttribution | null> {
    try {
      const params = new URLSearchParams({
        action: 'query',
        generator: 'search',
        gsrsearch: query.trim(),
        gsrnamespace: '6',
        gsrlimit: '6',
        prop: 'imageinfo',
        iiprop: 'url|mime|extmetadata',
        iiurlwidth: '500',
        format: 'json',
        origin: '*',
      });
      const url = `https://commons.wikimedia.org/w/api.php?${params.toString()}`;
      const { data } = await auditedScientificFetch<CommonsSearchResponse>(
        'WikimediaCommons',
        url,
        'CC BY-SA / Public Domain (Wikimedia Commons)',
        signal ? { signal } : undefined,
      );
      const rawPages = data.query?.pages;
      if (!rawPages) return null;

      const pages = Array.isArray(rawPages) ? rawPages : Object.values(rawPages);
      for (const pageObj of pages) {
        const info = pageObj.imageinfo?.[0];
        if (!info) continue;
        const extracted = extractWikimediaExtMetadata(info);
        if (extracted) {
          return {
            imageUrl: extracted.imageUrl,
            source: 'WikimediaCommons',
            license: extracted.license,
            attribution: extracted.attribution,
            sourcePageUrl: info.descriptionurl,
            isSilhouette: false,
          };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchINatTaxonJson(
    inatId: number,
    signal?: AbortSignal,
  ): Promise<InatTaxonPayload | null> {
    try {
      const url = `https://api.inaturalist.org/v1/taxa/${inatId}`;
      const { data } = await auditedScientificFetch<InatTaxaResponse>(
        'iNaturalist',
        url,
        'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
        signal ? { signal } : undefined,
      );
      return data.results?.[0] ?? null;
    } catch {
      return null;
    }
  }

  private async fetchINatBatchTaxa(
    ids: readonly number[],
    signal?: AbortSignal,
  ): Promise<InatTaxonPayload[] | null> {
    if (ids.length === 0) return null;
    try {
      const slice = ids.slice(0, 30);
      const joinedIds = slice.join(',');
      const url = `https://api.inaturalist.org/v1/taxa/${joinedIds}`;
      const { data } = await auditedScientificFetch<InatTaxaResponse>(
        'iNaturalist',
        url,
        'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
        signal ? { signal } : undefined,
      );
      const byId = new Map<number, InatTaxonPayload>();
      for (const obj of data.results ?? []) {
        if (obj.id && obj.id > 0) byId.set(obj.id, obj);
      }
      const ordered: InatTaxonPayload[] = [];
      for (const id of slice) {
        const match = byId.get(id);
        if (match) ordered.push(match);
      }
      return ordered;
    } catch {
      return null;
    }
  }

  private async findExactINatTaxonByName(
    scientificName: string,
    signal?: AbortSignal,
  ): Promise<InatTaxonPayload | null> {
    try {
      const encoded = encodeURIComponent(scientificName.trim());
      const url = `https://api.inaturalist.org/v1/taxa?q=${encoded}&per_page=8`;
      const { data } = await auditedScientificFetch<InatTaxaResponse>(
        'iNaturalist',
        url,
        'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
        signal ? { signal } : undefined,
      );
      const targetLower = scientificName.trim().toLowerCase();
      for (const item of data.results ?? []) {
        if (item.name?.trim().toLowerCase() === targetLower) {
          if (item.id && item.id > 0) {
            return (await this.fetchINatTaxonJson(item.id, signal)) ?? item;
          }
          return item;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchINatChildrenList(
    parentInatId: number,
    signal?: AbortSignal,
  ): Promise<InatTaxonPayload[] | null> {
    try {
      const url = `https://api.inaturalist.org/v1/taxa?parent_id=${parentInatId}&per_page=30`;
      const { data } = await auditedScientificFetch<InatTaxaResponse>(
        'iNaturalist',
        url,
        'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
        signal ? { signal } : undefined,
      );
      return data.results ?? null;
    } catch {
      return null;
    }
  }

  private async fetchINatDescendantSpeciesOrGenera(
    ancestorInatId: number,
    signal?: AbortSignal,
  ): Promise<InatTaxonPayload[] | null> {
    try {
      const url = `https://api.inaturalist.org/v1/taxa?taxon_id=${ancestorInatId}&rank=genus,species&per_page=25`;
      const { data } = await auditedScientificFetch<InatTaxaResponse>(
        'iNaturalist',
        url,
        'CC BY-NC / CC0 / CC BY (iNaturalist Taxa API)',
        signal ? { signal } : undefined,
      );
      return data.results ?? null;
    } catch {
      return null;
    }
  }

  private async fetchGbifSpeciesJson(
    gbifKey: number,
    signal?: AbortSignal,
  ): Promise<GbifSpeciesPayload | null> {
    try {
      const url = `https://api.gbif.org/v1/species/${gbifKey}`;
      const { data } = await auditedScientificFetch<GbifSpeciesPayload>(
        'GBIF',
        url,
        'CC0 1.0 (GBIF Backbone Taxonomy)',
        signal ? { signal } : undefined,
      );
      return data;
    } catch {
      return null;
    }
  }

  private async findGbifSpeciesByName(
    scientificName: string,
    signal?: AbortSignal,
  ): Promise<GbifSpeciesPayload | null> {
    try {
      const encoded = encodeURIComponent(scientificName.trim());
      const url = `https://api.gbif.org/v1/species/match?name=${encoded}`;
      const { data } = await auditedScientificFetch<GbifSpeciesPayload>(
        'GBIF',
        url,
        'CC0 1.0 (GBIF Backbone Taxonomy)',
        signal ? { signal } : undefined,
      );
      const matchType = (data.matchType ?? '').toUpperCase();
      const matchedName = (data.canonicalName || data.scientificName || '')
        .trim()
        .toLowerCase();
      const requestedName = scientificName.trim().toLowerCase();
      if (
        matchType === 'NONE' ||
        matchType === 'FUZZY' ||
        (matchedName && !matchedName.startsWith(requestedName))
      ) {
        return null;
      }
      const usageKey = data.usageKey ?? 0;
      if (usageKey > 0) {
        return (await this.fetchGbifSpeciesJson(usageKey, signal)) ?? data;
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchGbifChildrenList(
    gbifKey: number,
    signal?: AbortSignal,
  ): Promise<GbifSpeciesPayload[] | null> {
    try {
      const searchUrl = `https://api.gbif.org/v1/species/search?datasetKey=${GBIF_BACKBONE_DATASET}&higherTaxonKey=${gbifKey}&status=ACCEPTED&limit=60`;
      const { data } = await auditedScientificFetch<GbifSearchResponse>(
        'GBIF',
        searchUrl,
        'CC0 1.0 (GBIF Backbone Taxonomy)',
        signal ? { signal } : undefined,
      );
      const rawResults = data.results ?? [];
      const direct = rawResults.filter(
        (item) => item.parentKey === gbifKey && isAcceptableGbifRecord(item),
      );
      if (direct.length > 0 || rawResults.length < 60) {
        return direct;
      }

      const fallbackUrl = `https://api.gbif.org/v1/species/${gbifKey}/children?limit=30`;
      const { data: fallbackData } = await auditedScientificFetch<GbifSearchResponse>(
        'GBIF',
        fallbackUrl,
        'CC0 1.0 (GBIF Backbone Taxonomy)',
        signal ? { signal } : undefined,
      );
      return (fallbackData.results ?? []).filter(isAcceptableGbifRecord);
    } catch {
      return null;
    }
  }

  private async fetchPbdbChildrenSummary(
    parentSciName: string,
    signal?: AbortSignal,
  ): Promise<Map<string, PbdbChildTaxonInfo> | null> {
    const clean = parentSciName.trim();
    if (
      !clean ||
      clean.toLowerCase() === 'parent clade' ||
      clean.toLowerCase().startsWith('luca')
    ) {
      return null;
    }
    try {
      const url = `https://paleobiodb.org/data1.2/taxa/list.json?name=${encodeURIComponent(clean)}&rel=children&show=app,ext&vocab=pbdb`;
      const { data } = await auditedScientificFetch<PbdbTaxaListResponse>(
        'PBDB',
        url,
        'CC0 1.0 (Paleobiology Database)',
        signal ? { signal } : undefined,
      );
      const map = new Map<string, PbdbChildTaxonInfo>();
      for (const rec of data.records ?? []) {
        const sciName = rec.taxon_name?.trim() ?? '';
        if (!sciName) continue;
        const normKey = sciName.toLowerCase();
        const taxonNo = String(rec.taxon_no ?? rec.orig_no ?? '').trim();
        if (!taxonNo) continue;

        const diff = (rec.difference ?? '').trim().toLowerCase();
        const isHardInvalid =
          diff.includes('nomen dubium') ||
          diff.includes('nomen nudum') ||
          diff.includes('nomen vanum') ||
          diff.includes('invalid') ||
          diff.includes('obsolete') ||
          diff.includes('recombined as');
        const isSynonym = diff.includes('synonym') || diff.includes('replaced by');
        const earlyAgeMa =
          typeof rec.firstapp_max_ma === 'number' && Number.isFinite(rec.firstapp_max_ma)
            ? rec.firstapp_max_ma
            : null;
        const lateAgeMa =
          typeof rec.lastapp_min_ma === 'number' && Number.isFinite(rec.lastapp_min_ma)
            ? rec.lastapp_min_ma
            : null;
        const isExtant = rec.is_extant === 'extant';
        const isExtinct =
          rec.is_extant === 'extinct' ||
          (!isExtant && lateAgeMa !== null && lateAgeMa > 0.012);
        const rawRank = (rec.taxon_rank ?? 'clade').trim();

        const candidate: PbdbChildTaxonInfo = {
          taxonNo,
          scientificName: sciName,
          rank: mapRank(rawRank),
          rawRank,
          isExtinct,
          isExtant,
          isHardInvalid,
          isSynonym,
          earlyAgeMa,
          lateAgeMa,
          earlyInterval: rec.early_interval?.trim() || null,
          lateInterval: rec.late_interval?.trim() || null,
          occurrenceCount:
            typeof rec.n_occs === 'number' && Number.isFinite(rec.n_occs) && rec.n_occs > 0
              ? rec.n_occs
              : null,
        };

        const existing = map.get(normKey);
        if (!existing) {
          map.set(normKey, candidate);
        } else {
          const existingAccepted = !existing.isHardInvalid && !existing.isSynonym;
          const candidateAccepted = !candidate.isHardInvalid && !candidate.isSynonym;
          if (candidateAccepted && !existingAccepted) {
            map.set(normKey, candidate);
          }
        }
      }
      return map;
    } catch {
      return null;
    }
  }

  private async enrichDescendantsFromWikipediaBatch(
    nodes: readonly TaxonNode[],
    signal?: AbortSignal,
  ): Promise<TaxonNode[]> {
    const candidates = nodes
      .filter(
        (n) =>
          !this.db.findSeedByScientificName(n.scientificName) &&
          (isPlaceholderSynapomorphy(n.synapomorphy) || !n.imageUrl),
      )
      .slice(0, 20);
    if (candidates.length === 0) {
      return [...nodes];
    }

    interface MwBatchDetailPage {
      title?: string;
      missing?: boolean;
      description?: string;
      extract?: string;
      thumbnail?: { source?: string };
    }
    interface MwBatchDetailResponse {
      query?: {
        normalized?: { from: string; to: string }[];
        redirects?: { from: string; to: string }[];
        pages?: MwBatchDetailPage[] | Record<string, MwBatchDetailPage>;
      };
    }

    try {
      const titles = candidates.map((n) => n.scientificName.trim()).join('|');
      const params = new URLSearchParams({
        action: 'query',
        prop: 'description|extracts|pageimages',
        exintro: '1',
        exsentences: '1',
        explaintext: '1',
        exlimit: '20',
        piprop: 'thumbnail',
        pithumbsize: '500',
        pilicense: 'free',
        redirects: '1',
        titles,
        format: 'json',
        formatversion: '2',
        origin: '*',
      });
      const url = `https://en.wikipedia.org/w/api.php?${params.toString()}`;
      const { data } = await auditedScientificFetch<MwBatchDetailResponse>(
        'Wikipedia',
        url,
        'CC BY-SA / Public Domain (Wikimedia Commons)',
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
      const resolveTitle = (raw: string): string => {
        const s1 = normMap.get(raw) ?? raw;
        return redirMap.get(s1) ?? s1;
      };

      const rawPages = data.query?.pages ?? [];
      const pageList: MwBatchDetailPage[] = Array.isArray(rawPages)
        ? rawPages
        : Object.values(rawPages);
      const pageByLowerTitle = new Map<string, MwBatchDetailPage>();
      for (const page of pageList) {
        if (!page || page.missing || !page.title) continue;
        pageByLowerTitle.set(page.title.toLowerCase(), page);
      }

      const candidateIds = new Set(candidates.map((c) => c.id));
      return nodes.map((node) => {
        if (!candidateIds.has(node.id)) return node;
        const resolvedTitle = resolveTitle(node.scientificName.trim()).toLowerCase();
        const page =
          pageByLowerTitle.get(resolvedTitle) ??
          pageByLowerTitle.get(node.scientificName.trim().toLowerCase());
        if (!page) return node;

        const cleanExtract = page.extract?.trim() ?? '';
        const cleanDesc = page.description?.trim() ?? '';
        const wikiSummary =
          cleanExtract ||
          (cleanDesc.split(/\s+/).length >= 4 ? cleanDesc : '');

        const shouldReplaceDescription =
          wikiSummary.length > 0 &&
          (isPlaceholderDescription(node.description) ||
            node.description.startsWith('Fossil record from ') ||
            node.description.endsWith('recorded on iNaturalist.'));

        let nextImageUrl = node.imageUrl;
        let nextMedia = node.media;
        if (!nextImageUrl && page.thumbnail?.source) {
          const normalizedThumb = normalizeWikimediaThumbStepUrl(page.thumbnail.source);
          if (isAllowedMediaUrl(normalizedThumb)) {
            const pageTitle = page.title || node.scientificName;
            const wikiMedia: TaxonMediaAttribution = {
              imageUrl: normalizedThumb,
              source: 'Wikipedia',
              license: 'CC BY-SA / Public Domain (Wikimedia Commons)',
              attribution: `Wikipedia / Wikimedia Commons (${pageTitle})`,
              sourcePageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle.replace(/ /g, '_'))}`,
              isSilhouette: false,
            };
            this.setImageCache(node.scientificName.toLowerCase(), wikiMedia);
            nextImageUrl = normalizedThumb;
            nextMedia = wikiMedia;
          }
        }

        if (!shouldReplaceDescription && nextImageUrl === node.imageUrl) {
          return node;
        }

        return {
          ...node,
          description: shouldReplaceDescription ? wikiSummary : node.description,
          imageUrl: nextImageUrl,
          ...(nextMedia ? { media: nextMedia } : {}),
        };
      });
    } catch {
      return [...nodes];
    }
  }

  private async fetchWikipediaSummaryWithFallback(
    scientificName: string,
    commonName: string | null,
    signal?: AbortSignal,
  ): Promise<WikiSummaryPayload | null> {
    const primary = await this.fetchWikipediaSummaryJson(scientificName, signal);
    if (primary) return primary;
    if (commonName && commonName.trim()) {
      return this.fetchWikipediaSummaryJson(commonName, signal);
    }
    return null;
  }

  private async fetchWikipediaSummaryJson(
    title: string,
    signal?: AbortSignal,
  ): Promise<WikiSummaryPayload | null> {
    try {
      const searchTitle = encodeURIComponent(title.trim().replace(/\s+/g, '_'));
      const wikiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${searchTitle}`;
      const { data } = await auditedScientificFetch<WikiSummaryPayload>(
        'Wikipedia',
        wikiUrl,
        'CC BY-SA / Public Domain (Wikipedia REST Summary)',
        signal ? { signal } : undefined,
      );
      return data;
    } catch {
      return null;
    }
  }

  private parseINatTaxaArray(
    array: readonly InatTaxonPayload[],
    domain: DomainId,
    parentId: string,
    parentSciName: string,
    parentRank: TaxonRankId,
    parentIsExtinct: boolean,
    isSibling: boolean,
    outMap: Map<string, TaxonNode>,
    excludeSciName: string | undefined,
    pbdbChildren: ReadonlyMap<string, PbdbChildTaxonInfo> | null,
    inatAcceptedNames: Set<string>,
  ): void {
    const maxItems = Math.min(array.length, 25);
    const excludeLower = excludeSciName?.trim().toLowerCase();
    for (let j = 0; j < maxItems; j += 1) {
      const cObj = array[j];
      if (!cObj) continue;
      const cId = cObj.id ?? 0;
      const cName = cObj.name?.trim() ?? '';
      if (!cName || cId <= 0) continue;
      if (isInvalidOrNonCladisticTaxonName(cName)) continue;
      if (excludeLower && cName.toLowerCase() === excludeLower) continue;

      const normKey = cName.toLowerCase();
      const cRank = mapRank(cObj.rank ?? 'SPECIES');
      const existingSeed = this.db.findSeedByScientificName(cName);
      if (
        !passesGenusBinomialConsistency(
          parentSciName,
          parentRank,
          cName,
          cRank,
          Boolean(existingSeed),
        )
      ) {
        continue;
      }

      inatAcceptedNames.add(normKey);

      const cCommon = sanitizeVernacularCommonName(
        cObj.preferred_common_name?.trim()
          ? formatTitleCase(cObj.preferred_common_name)
          : null,
      );
      const pbdbInfo = pbdbChildren?.get(normKey);
      const cExtinct =
        cObj.extinct === true || parentIsExtinct || pbdbInfo?.isExtinct === true;
      const pbdbTemporal = cExtinct ? formatPbdbTemporalFields(pbdbInfo) : null;
      const pbdbStrat = cExtinct ? formatPbdbChildStratigraphy(pbdbInfo) : null;
      const cMedia = toInatMediaAttribution(cObj.default_photo);
      if (cMedia) {
        this.setImageCache(normKey, cMedia);
      }
      const existingDbNode = this.db.findTaxonByScientificName(cName);
      const nodeId = existingDbNode?.id ?? `online-inat-${cId}`;
      const mergedMedia = existingDbNode?.media ?? cMedia;
      const mergedImageUrl = existingDbNode?.imageUrl ?? cMedia?.imageUrl ?? null;
      const obsCount =
        typeof cObj.observations_count === 'number' &&
        Number.isFinite(cObj.observations_count) &&
        cObj.observations_count > 0
          ? cObj.observations_count
          : 0;

      const node = this.db.normalizeTaxonExtinction(
        {
          id: nodeId,
          scientificName: cName,
          commonName: existingDbNode?.commonName ?? cCommon,
          domain: existingDbNode?.domain ?? domain,
          rank: existingDbNode?.rank ?? cRank,
          isExtinct: existingDbNode?.isExtinct === true || cExtinct,
          extinctionTime: cExtinct
            ? (pbdbTemporal?.extinctionTime ??
              existingDbNode?.extinctionTime ??
              'Fossil record (Prehistoric)')
            : (existingDbNode?.extinctionTime ?? null),
          temporalRange: cExtinct
            ? (pbdbTemporal?.temporalRange ?? 'Fossil record')
            : 'Extant (Living)',
          geologicalPeriod: cExtinct
            ? (pbdbStrat?.geologicalPeriod ?? 'Prehistoric')
            : 'Holocene',
          synapomorphy:
            existingDbNode && !isPlaceholderSynapomorphy(existingDbNode.synapomorphy)
              ? existingDbNode.synapomorphy
              : isSibling
                ? `Sibling lineage sharing immediate ancestor ${parentSciName}`
                : `Descendant sub-clade of ${parentSciName}`,
          description:
            existingDbNode && !isPlaceholderDescription(existingDbNode.description)
              ? existingDbNode.description
              : (pbdbStrat?.summary ??
                (!cExtinct && obsCount > 0
                  ? `${obsCount.toLocaleString('en-US')} global observations recorded on iNaturalist.`
                  : isSibling
                    ? `Sister taxon of the same parent clade (${parentSciName}).`
                    : `Daughter lineage of ${parentSciName}.`)),
          habitat: existingDbNode?.habitat ?? 'Worldwide',
          dietOrMetabolism: existingDbNode?.dietOrMetabolism ?? 'Heterotrophic / Autotrophic',
          imageUrl: mergedImageUrl,
          ...(mergedMedia ? { media: mergedMedia } : {}),
          parentId,
          childrenIds: existingDbNode?.childrenIds ?? [],
          ancestorPathIds: existingDbNode?.ancestorPathIds ?? [],
          fossilOrDiscoveryLocation: existingDbNode?.fossilOrDiscoveryLocation ?? null,
        },
        [parentSciName, cName],
      );

      const prev = outMap.get(normKey);
      outMap.set(
        normKey,
        prev
          ? this.db.normalizeTaxonExtinction(
              {
                ...prev,
                commonName: prev.commonName ?? node.commonName,
                imageUrl: prev.imageUrl ?? node.imageUrl,
                media: prev.media ?? node.media,
                isExtinct: prev.isExtinct || node.isExtinct,
              },
              [parentSciName, cName],
            )
          : node,
      );
    }
  }

  private parseGbifTaxaArray(
    array: readonly GbifSpeciesPayload[],
    domain: DomainId,
    parentId: string,
    parentSciName: string,
    parentRank: TaxonRankId,
    parentIsExtinct: boolean,
    isSibling: boolean,
    outMap: Map<string, TaxonNode>,
    excludeSciName: string | undefined,
    pbdbChildren: ReadonlyMap<string, PbdbChildTaxonInfo> | null,
    inatAcceptedNames: ReadonlySet<string>,
  ): void {
    const maxItems = Math.min(array.length, 25);
    const excludeLower = excludeSciName?.trim().toLowerCase();
    for (let j = 0; j < maxItems; j += 1) {
      const cObj = array[j];
      if (!cObj || !isAcceptableGbifRecord(cObj)) continue;

      const cKey = cObj.key ?? 0;
      const cName = (cObj.canonicalName || cObj.scientificName || '').trim();
      if (!cName || cKey <= 0) continue;
      if (excludeLower && cName.toLowerCase() === excludeLower) continue;

      const normKey = cName.toLowerCase();
      if (
        domain !== 'ROOT' &&
        typeof cObj.kingdom === 'string' &&
        cObj.kingdom.trim().length > 0 &&
        mapKingdomToDomain(cObj.kingdom) !== domain
      ) {
        continue;
      }
      const cRank = mapRank(cObj.rank ?? 'SPECIES');
      const existingSeed = this.db.findSeedByScientificName(cName);
      if (
        !passesGenusBinomialConsistency(
          parentSciName,
          parentRank,
          cName,
          cRank,
          Boolean(existingSeed),
        )
      ) {
        continue;
      }

      const pbdbInfo = pbdbChildren?.get(normKey);
      const constituentKey = cObj.constituentKey ?? '';
      const corroboratedByInat = inatAcceptedNames.has(normKey);

      if (!existingSeed && !corroboratedByInat) {
        if (pbdbInfo?.isHardInvalid) continue;
        if (
          pbdbInfo?.isSynonym &&
          constituentKey &&
          GBIF_NOMENCLATURAL_ONLY_CONSTITUENTS.has(constituentKey)
        ) {
          continue;
        }
      }

      const cCommon = sanitizeVernacularCommonName(
        cObj.vernacularName?.trim()
          ? formatTitleCase(cObj.vernacularName)
          : null,
      );
      const cExtinct =
        extractGbifExtinctStatus(cObj) ||
        parentIsExtinct ||
        pbdbInfo?.isExtinct === true;

      const existingDbNode = this.db.findTaxonByScientificName(cName);
      const existingInMap = outMap.get(normKey);
      const inferredExtinct = Boolean(
        existingInMap?.isExtinct === true ||
          existingDbNode?.isExtinct === true ||
          cExtinct ||
          this.db.inferIsExtinct({
            scientificName: cName,
            commonName: cCommon,
            explicitExtinct: cExtinct,
            parentId,
            hierarchyNames: [parentSciName, cName],
          }),
      );

      // Authority gate: uncorroborated extant species/subspecies from nomenclatural-only
      // or stale GBIF PBDB constituents are dropped to avoid ZooBank/iBOL/Linnaean pollution.
      if (
        !parentIsExtinct &&
        (cRank === 'species' || cRank === 'subspecies') &&
        !inferredExtinct &&
        !existingSeed &&
        constituentKey &&
        GBIF_NON_EXTANT_AUTHORITY_CONSTITUENTS.has(constituentKey) &&
        !corroboratedByInat
      ) {
        continue;
      }

      const pbdbTemporal = inferredExtinct ? formatPbdbTemporalFields(pbdbInfo) : null;
      const pbdbStrat = inferredExtinct ? formatPbdbChildStratigraphy(pbdbInfo) : null;
      const nodeId = existingInMap?.id ?? existingDbNode?.id ?? `online-${cKey}`;
      const mergedMedia = existingInMap?.media ?? existingDbNode?.media;
      const mergedImageUrl =
        existingInMap?.imageUrl ?? existingDbNode?.imageUrl ?? null;

      const node = this.db.normalizeTaxonExtinction(
        {
          id: nodeId,
          scientificName: cName,
          commonName: existingInMap?.commonName ?? existingDbNode?.commonName ?? cCommon,
          domain: existingDbNode?.domain ?? domain,
          rank: existingInMap?.rank ?? existingDbNode?.rank ?? cRank,
          isExtinct: inferredExtinct,
          extinctionTime: inferredExtinct
            ? (pbdbTemporal?.extinctionTime ??
              existingInMap?.extinctionTime ??
              existingDbNode?.extinctionTime ??
              'Fossil record (Prehistoric)')
            : (existingDbNode?.extinctionTime ?? null),
          temporalRange: inferredExtinct
            ? (pbdbTemporal?.temporalRange ??
              (existingInMap?.temporalRange &&
              !existingInMap.temporalRange.toLowerCase().includes('extant')
                ? existingInMap.temporalRange
                : 'Fossil record'))
            : 'Extant (Living)',
          geologicalPeriod: inferredExtinct
            ? (pbdbStrat?.geologicalPeriod ?? 'Prehistoric')
            : 'Holocene (Present)',
          synapomorphy:
            existingDbNode && !isPlaceholderSynapomorphy(existingDbNode.synapomorphy)
              ? existingDbNode.synapomorphy
              : isSibling
                ? `Sibling lineage sharing immediate ancestor ${parentSciName}`
                : `Descendant sub-clade of ${parentSciName}`,
          description:
            existingDbNode && !isPlaceholderDescription(existingDbNode.description)
              ? existingDbNode.description
              : (pbdbStrat?.summary ??
                (isSibling
                  ? `Sister taxon of the same parent clade (${parentSciName}).`
                  : `Daughter lineage of ${parentSciName}.`)),
          habitat: existingDbNode?.habitat ?? 'Worldwide',
          dietOrMetabolism: existingDbNode?.dietOrMetabolism ?? 'Heterotrophic / Autotrophic',
          imageUrl: mergedImageUrl,
          ...(mergedMedia ? { media: mergedMedia } : {}),
          parentId,
          childrenIds: existingDbNode?.childrenIds ?? [],
          ancestorPathIds: existingDbNode?.ancestorPathIds ?? [],
          fossilOrDiscoveryLocation: existingDbNode?.fossilOrDiscoveryLocation ?? null,
        },
        [parentSciName, cName],
      );
      outMap.set(normKey, node);
    }
  }

  private mergePbdbAcceptedFossilChildren(
    pbdbChildren: ReadonlyMap<string, PbdbChildTaxonInfo>,
    domain: DomainId,
    parentId: string,
    parentSciName: string,
    parentRank: TaxonRankId,
    isSibling: boolean,
    outMap: Map<string, TaxonNode>,
    excludeSciName: string | undefined,
  ): void {
    const excludeLower = excludeSciName?.trim().toLowerCase();
    let addedCount = 0;
    for (const [normKey, info] of pbdbChildren.entries()) {
      if (outMap.size >= 25) break;
      if (isSibling && addedCount >= 6) break;
      if (!info.isExtinct || info.isHardInvalid || info.isSynonym) continue;
      if (outMap.has(normKey)) continue;
      if (excludeLower && normKey === excludeLower) continue;
      if (info.rawRank.toLowerCase() === 'subgenus') continue;
      if (info.rank === 'subspecies' && parentRank === 'species') continue;
      if (isInvalidOrNonCladisticTaxonName(info.scientificName)) continue;

      const existingSeed = this.db.findSeedByScientificName(info.scientificName);
      if (
        !passesGenusBinomialConsistency(
          parentSciName,
          parentRank,
          info.scientificName,
          info.rank,
          Boolean(existingSeed),
        )
      ) {
        continue;
      }

      const existingDbNode = this.db.findTaxonByScientificName(info.scientificName);
      const temporal = formatPbdbTemporalFields(info);
      const strat = formatPbdbChildStratigraphy(info);
      const nodeId = existingDbNode?.id ?? `online-pbdb-${info.taxonNo}`;

      const node = this.db.normalizeTaxonExtinction(
        {
          id: nodeId,
          scientificName: info.scientificName,
          commonName: existingDbNode?.commonName ?? null,
          domain: existingDbNode?.domain ?? domain,
          rank: existingDbNode?.rank ?? info.rank,
          isExtinct: true,
          extinctionTime:
            temporal?.extinctionTime ??
            existingDbNode?.extinctionTime ??
            'Fossil record (Prehistoric)',
          temporalRange: temporal?.temporalRange ?? 'Fossil record',
          geologicalPeriod: strat?.geologicalPeriod ?? 'Prehistoric',
          synapomorphy:
            existingDbNode && !isPlaceholderSynapomorphy(existingDbNode.synapomorphy)
              ? existingDbNode.synapomorphy
              : isSibling
                ? `Fossil sibling lineage sharing immediate ancestor ${parentSciName}`
                : `Fossil descendant sub-clade of ${parentSciName}`,
          description:
            existingDbNode && !isPlaceholderDescription(existingDbNode.description)
              ? existingDbNode.description
              : (strat?.summary ??
                (isSibling
                  ? `Extinct sister taxon of the same parent clade (${parentSciName}), documented in the Paleobiology Database.`
                  : `Extinct daughter lineage of ${parentSciName}, documented in the Paleobiology Database.`)),
          habitat: existingDbNode?.habitat ?? 'Prehistoric environment',
          dietOrMetabolism: existingDbNode?.dietOrMetabolism ?? 'Heterotrophic / Autotrophic',
          imageUrl: existingDbNode?.imageUrl ?? null,
          ...(existingDbNode?.media ? { media: existingDbNode.media } : {}),
          parentId,
          childrenIds: existingDbNode?.childrenIds ?? [],
          ancestorPathIds: existingDbNode?.ancestorPathIds ?? [],
          fossilOrDiscoveryLocation: existingDbNode?.fossilOrDiscoveryLocation ?? null,
          ...(() => {
            const parsedPbdbNo = Number.parseInt(info.taxonNo, 10);
            return Number.isFinite(parsedPbdbNo) && parsedPbdbNo > 0
              ? { pbdbTaxonNo: parsedPbdbNo }
              : {};
          })(),
        },
        [parentSciName, info.scientificName],
      );
      outMap.set(normKey, node);
      addedCount += 1;
    }
  }
}

export const onlineTaxonomyService = new OnlineTaxonomyService();
