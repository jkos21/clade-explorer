import {
  CANONICAL_CLADES,
  CANONICAL_SPLITS,
  SEED_PALEO_LOCALITIES,
} from '../data/canonicalSplits.ts';
import {
  EVOLUTIONARY_JOURNEYS,
  EVOLUTIONARY_LEAPS,
} from '../data/discoveryContent.ts';
import { SEED_TAXA_BY_ID } from '../data/seedTaxa/index.ts';
import type { CladeNode } from '../types/lineage.ts';
import type { TaxonNode, TaxonStratigraphy } from './contracts.ts';
import { isPlaceholderDescription } from './taxonomyDatabase.ts';

export interface DossierLeapInfo {
  readonly title: string;
  readonly timeAgo: string;
  readonly summary: string;
  readonly impactOnLife: string;
}

export interface DossierJourneyNote {
  readonly journeyTitle: string;
  readonly stopTitle: string;
  readonly narrative: string;
  readonly highlightQuestion?: string;
}

export interface DossierExtendedOverview {
  readonly wikiExtract: string | null;
  readonly extraDescription: string | null;
  readonly leap: DossierLeapInfo | null;
  readonly journeyNotes: readonly DossierJourneyNote[];
}

export interface DossierLocalityRef {
  readonly formation: string;
  readonly paleoContinent?: string;
  readonly ageMa: number;
}

export interface DossierDeepTimeInfo {
  readonly stratigraphy: TaxonStratigraphy | null;
  readonly ageSpanLabel: string | null;
  readonly extinctionTime: string | null;
  readonly paleogeographySummary: string | null;
  readonly discoveryLocation: string | null;
  readonly localities: readonly DossierLocalityRef[];
  readonly pbdbOccurrenceCount: number | null;
  readonly pbdbChildTaxaCount: number | null;
  readonly pbdbIntervalSpan: string | null;
}

export interface DossierSplitContext {
  readonly title: string;
  readonly divergenceAgeMa: number;
  readonly geologicalContext: string;
  readonly livingDescendants: string;
}

export interface DossierTraitsAndBiodiversity {
  readonly diagnosticTraits: readonly string[];
  readonly splitContext: DossierSplitContext | null;
  readonly threatStatusLabels: readonly string[];
  readonly gbifDescendantCount: number | null;
  readonly inatObservationCount: number | null;
  readonly habitatBiomes: readonly string[];
}

export interface DossierExternalLink {
  readonly id: string;
  readonly label: string;
  readonly subtitle: string;
  readonly url: string;
}

export interface TaxonDossier {
  readonly leadSummary: string;
  readonly extendedOverview: DossierExtendedOverview | null;
  readonly deepTime: DossierDeepTimeInfo | null;
  readonly traitsAndBiodiversity: DossierTraitsAndBiodiversity | null;
  readonly externalLinks: readonly DossierExternalLink[];
}

const CANONICAL_CLADE_LIST: readonly CladeNode[] = Object.values(CANONICAL_CLADES);

const IUCN_STATUS_LABELS: Readonly<Record<string, string>> = {
  EX: 'Extinct (EX)',
  EW: 'Extinct in the Wild (EW)',
  CR: 'Critically Endangered (CR)',
  EN: 'Endangered (EN)',
  VU: 'Vulnerable (VU)',
  NT: 'Near Threatened (NT)',
  LC: 'Least Concern (LC)',
  DD: 'Data Deficient (DD)',
  NE: 'Not Evaluated (NE)',
};

const MAX_LEAD_CHARS = 260;

function stripParenthetical(name: string): string {
  return name.replace(/\s*\([^)]*\)/g, '').trim();
}

function normalizeForCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractWordSet(text: string): Set<string> {
  const words = normalizeForCompare(text)
    .split(' ')
    .filter((w) => w.length >= 4);
  return new Set(words);
}

function isNearDuplicateTrait(candidate: string, existingList: readonly string[]): boolean {
  const normCand = normalizeForCompare(candidate);
  if (!normCand) return true;
  const candWords = extractWordSet(candidate);

  for (const existing of existingList) {
    const normEx = normalizeForCompare(existing);
    if (!normEx) continue;
    if (normEx === normCand || normEx.includes(normCand) || normCand.includes(normEx)) {
      return true;
    }
    if (candWords.size >= 3) {
      const exWords = extractWordSet(existing);
      let overlap = 0;
      for (const word of candWords) {
        if (exWords.has(word)) overlap += 1;
      }
      if (overlap / candWords.size >= 0.7) {
        return true;
      }
    }
  }
  return false;
}

function matchCanonicalClade(taxon: TaxonNode): CladeNode | null {
  if (taxon.id === 'luca') {
    return CANONICAL_CLADES['root_luca'] ?? null;
  }
  const targetLower = taxon.scientificName.trim().toLowerCase();
  const targetBase = stripParenthetical(targetLower);

  for (const clade of CANONICAL_CLADE_LIST) {
    const cladeLower = clade.scientificName.trim().toLowerCase();
    const cladeBase = stripParenthetical(cladeLower);
    if (cladeLower === targetLower || cladeBase === targetBase) {
      return clade;
    }
  }
  return null;
}

function splitSentences(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;
    const next = trimmed[i + 1];
    if (next !== ' ' && next !== '\n' && next !== undefined) continue;
    const prevSlice = trimmed.slice(Math.max(0, i - 4), i + 1).toLowerCase();
    if (/\b(?:e\.g|i\.e|ca|sp|ssp|var|st|vs|no)\.$/.test(prevSlice)) {
      continue;
    }
    const prevChar = trimmed[i - 1];
    const prevPrevChar = trimmed[i - 2];
    if (
      ch === '.' &&
      prevChar !== undefined &&
      /[A-Za-z]/.test(prevChar) &&
      (prevPrevChar === undefined || prevPrevChar === ' ')
    ) {
      // Initial like "H. sapiens" or "T. rex"
      continue;
    }
    const sentence = trimmed.slice(start, i + 1).trim();
    if (sentence.length > 0) parts.push(sentence);
    start = i + 1;
  }
  const remainder = trimmed.slice(start).trim();
  if (remainder.length > 0) parts.push(remainder);
  return parts;
}

function splitLeadAndExtra(description: string): {
  leadSummary: string;
  extraDescription: string | null;
} {
  const trimmed = description.trim();
  if (!trimmed) {
    return { leadSummary: '', extraDescription: null };
  }
  if (trimmed.length <= MAX_LEAD_CHARS) {
    return { leadSummary: trimmed, extraDescription: null };
  }

  const sentences = splitSentences(trimmed);
  if (sentences.length <= 1) {
    return { leadSummary: trimmed, extraDescription: null };
  }

  const leadParts: string[] = [sentences[0]!];
  let idx = 1;
  while (
    idx < sentences.length &&
    idx < 2 &&
    leadParts.join(' ').length + 1 + sentences[idx]!.length <= MAX_LEAD_CHARS
  ) {
    leadParts.push(sentences[idx]!);
    idx += 1;
  }

  const rest = sentences.slice(idx).join(' ').trim();
  return {
    leadSummary: leadParts.join(' '),
    extraDescription: rest.length > 0 ? rest : null,
  };
}

function formatAgeMa(ageMa: number): string {
  if (!Number.isFinite(ageMa)) return '';
  if (ageMa <= 0) return 'Present';
  if (ageMa >= 100) return `${Math.round(ageMa).toLocaleString('en-US')} Ma`;
  if (ageMa >= 1) return `${Number(ageMa.toFixed(1))} Ma`;
  const kya = Math.round(ageMa * 1000);
  return `${kya.toLocaleString('en-US')} ka`;
}

function formatAgeSpanLabel(strat: TaxonStratigraphy): string | null {
  if (!Number.isFinite(strat.earlyAgeMa) || !Number.isFinite(strat.lateAgeMa)) {
    return null;
  }
  const early = formatAgeMa(strat.earlyAgeMa);
  const late = formatAgeMa(strat.lateAgeMa);
  if (!early && !late) return null;
  if (strat.lateAgeMa <= 0) {
    return `~${early} – Present`;
  }
  return `~${early} – ${late}`;
}

function formatBiomeLabel(raw: string): string {
  const cleaned = raw.trim().replace(/_/g, ' ').toLowerCase();
  if (!cleaned) return '';
  return cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function formatThreatStatusLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const upper = trimmed.toUpperCase();
  return IUCN_STATUS_LABELS[upper] ?? formatBiomeLabel(trimmed);
}

function stripLeadingMatchingSentence(extract: string, leadSummary: string): string | null {
  const cleanExtract = extract.trim();
  if (!cleanExtract) return null;
  const normExtract = normalizeForCompare(cleanExtract);
  const normLead = normalizeForCompare(leadSummary);
  if (!normExtract) return null;
  if (normExtract === normLead) return null;

  if (normLead && normExtract.startsWith(normLead)) {
    const sentences = splitSentences(cleanExtract);
    const leadCount = splitSentences(leadSummary).length;
    const remainder = sentences.slice(Math.max(1, leadCount)).join(' ').trim();
    return remainder.length > 0 ? remainder : null;
  }

  return cleanExtract;
}

export function buildTaxonDossier(taxon: TaxonNode): TaxonDossier {
  const enrichment = taxon.enrichment;
  const canonicalClade = matchCanonicalClade(taxon);
  const cleanSciName = stripParenthetical(taxon.scientificName.trim());
  const isSeedNode = Boolean(SEED_TAXA_BY_ID[taxon.id]);

  // 1. Lead summary vs extended prose
  const rawDescription = taxon.description.trim();
  const hasCuratedDescription =
    rawDescription.length > 0 && !isPlaceholderDescription(rawDescription);

  const wikiExtractRaw = enrichment?.wikiExtract?.trim() || null;
  const { leadSummary, extraDescription } = hasCuratedDescription
    ? splitLeadAndExtra(rawDescription)
    : wikiExtractRaw
      ? splitLeadAndExtra(wikiExtractRaw)
      : { leadSummary: rawDescription, extraDescription: null };

  const wikiExtractForAccordion = wikiExtractRaw
    ? stripLeadingMatchingSentence(wikiExtractRaw, leadSummary)
    : null;

  const extraDescForAccordion =
    extraDescription &&
    (!wikiExtractForAccordion ||
      !normalizeForCompare(wikiExtractForAccordion).includes(normalizeForCompare(extraDescription)))
      ? extraDescription
      : null;

  const matchedLeap = EVOLUTIONARY_LEAPS.find((l) => l.cladeId === taxon.id) ?? null;
  const leapInfo: DossierLeapInfo | null = matchedLeap
    ? {
        title: matchedLeap.title,
        timeAgo: matchedLeap.timeAgo,
        summary: matchedLeap.summary,
        impactOnLife: matchedLeap.impactOnLife,
      }
    : null;

  const journeyNotes: DossierJourneyNote[] = [];
  for (const journey of EVOLUTIONARY_JOURNEYS) {
    for (const stop of journey.stops) {
      if (stop.taxonId !== taxon.id) continue;
      journeyNotes.push({
        journeyTitle: journey.title,
        stopTitle: stop.title,
        narrative: stop.narrative,
        ...(stop.highlightQuestion ? { highlightQuestion: stop.highlightQuestion } : {}),
      });
    }
  }

  const extendedOverview: DossierExtendedOverview | null =
    wikiExtractForAccordion || extraDescForAccordion || leapInfo || journeyNotes.length > 0
      ? {
          wikiExtract: wikiExtractForAccordion,
          extraDescription: extraDescForAccordion,
          leap: leapInfo,
          journeyNotes,
        }
      : null;

  // 2. Deep-time stratigraphy & fossil localities
  const stratigraphy: TaxonStratigraphy | null =
    taxon.stratigraphy ?? canonicalClade?.stratigraphy ?? null;
  const ageSpanLabel = stratigraphy ? formatAgeSpanLabel(stratigraphy) : null;
  const extinctionTime = taxon.extinctionTime?.trim() || null;
  const paleogeographySummary = canonicalClade?.paleogeographySummary?.trim() || null;
  const discoveryLocation = taxon.fossilOrDiscoveryLocation?.trim() || null;

  const lowerCleanSci = cleanSciName.toLowerCase();
  const seenFormations = new Set<string>();
  const localities: DossierLocalityRef[] = [];
  for (const loc of SEED_PALEO_LOCALITIES) {
    const locTaxonLower = stripParenthetical(loc.taxonName).toLowerCase();
    const matchesClade = Boolean(canonicalClade && loc.cladeId === canonicalClade.id);
    const matchesName =
      lowerCleanSci.length >= 4 &&
      (locTaxonLower === lowerCleanSci || locTaxonLower.startsWith(`${lowerCleanSci} `));
    if (!matchesClade && !matchesName) continue;
    const formation = loc.formation?.trim();
    if (!formation) continue;
    const dedupeKey = formation.toLowerCase();
    if (seenFormations.has(dedupeKey)) continue;
    seenFormations.add(dedupeKey);
    localities.push({
      formation,
      ...(loc.paleoContinent ? { paleoContinent: loc.paleoContinent } : {}),
      ageMa: loc.ageMa,
    });
  }

  const pbdbOccurrenceCount =
    typeof enrichment?.pbdbOccurrenceCount === 'number' && enrichment.pbdbOccurrenceCount > 0
      ? enrichment.pbdbOccurrenceCount
      : null;
  const pbdbChildTaxaCount =
    typeof enrichment?.pbdbChildTaxaCount === 'number' && enrichment.pbdbChildTaxaCount > 0
      ? enrichment.pbdbChildTaxaCount
      : null;
  const pbdbIntervalSpan = (() => {
    const early = enrichment?.pbdbEarlyInterval?.trim();
    const late = enrichment?.pbdbLateInterval?.trim();
    if (early && late && early.toLowerCase() !== late.toLowerCase()) {
      return `${early} – ${late}`;
    }
    return early || late || null;
  })();

  const deepTime: DossierDeepTimeInfo | null =
    stratigraphy ||
    paleogeographySummary ||
    discoveryLocation ||
    localities.length > 0 ||
    extinctionTime ||
    pbdbOccurrenceCount !== null ||
    pbdbChildTaxaCount !== null ||
    pbdbIntervalSpan !== null
      ? {
          stratigraphy,
          ageSpanLabel,
          extinctionTime,
          paleogeographySummary,
          discoveryLocation,
          localities,
          pbdbOccurrenceCount,
          pbdbChildTaxaCount,
          pbdbIntervalSpan,
        }
      : null;

  // 3. Diagnostic traits, divergence context & biodiversity metrics
  const baselineTraits = taxon.synapomorphy.trim() ? [taxon.synapomorphy.trim()] : [];
  const diagnosticTraits: string[] = [];
  const addTrait = (trait: string): void => {
    const trimmed = trait.trim();
    if (!trimmed) return;
    if (isNearDuplicateTrait(trimmed, [...baselineTraits, ...diagnosticTraits])) return;
    diagnosticTraits.push(trimmed);
  };

  if (canonicalClade) {
    for (const trait of canonicalClade.diagnosticTraits) {
      addTrait(trait);
    }
  }

  let splitContext: DossierSplitContext | null = null;
  if (canonicalClade) {
    for (const split of CANONICAL_SPLITS) {
      const matchedBranch =
        split.leftBranch.cladeId === canonicalClade.id
          ? split.leftBranch
          : split.rightBranch.cladeId === canonicalClade.id
            ? split.rightBranch
            : null;
      if (matchedBranch) {
        for (const trait of matchedBranch.keySynapomorphies) {
          addTrait(trait);
        }
        splitContext = {
          title: split.title,
          divergenceAgeMa: split.divergenceAgeMa,
          geologicalContext: split.geologicalContext,
          livingDescendants: matchedBranch.livingDescendants,
        };
        break;
      }
      if (split.parentCladeId === canonicalClade.id) {
        splitContext = {
          title: split.title,
          divergenceAgeMa: split.divergenceAgeMa,
          geologicalContext: split.geologicalContext,
          livingDescendants: `${split.leftBranch.livingDescendants}; ${split.rightBranch.livingDescendants}`,
        };
        break;
      }
    }
  }

  const threatStatusLabels = (enrichment?.gbifThreatStatuses ?? [])
    .map(formatThreatStatusLabel)
    .filter(Boolean);
  const habitatBiomes = (enrichment?.gbifHabitats ?? [])
    .map(formatBiomeLabel)
    .filter(Boolean);
  const gbifDescendantCount =
    typeof enrichment?.gbifDescendantCount === 'number' && enrichment.gbifDescendantCount > 0
      ? enrichment.gbifDescendantCount
      : null;
  const inatObservationCount =
    typeof enrichment?.inatObservationCount === 'number' && enrichment.inatObservationCount > 0
      ? enrichment.inatObservationCount
      : null;

  const traitsAndBiodiversity: DossierTraitsAndBiodiversity | null =
    diagnosticTraits.length > 0 ||
    splitContext !== null ||
    threatStatusLabels.length > 0 ||
    gbifDescendantCount !== null ||
    inatObservationCount !== null ||
    habitatBiomes.length > 0
      ? {
          diagnosticTraits,
          splitContext,
          threatStatusLabels,
          gbifDescendantCount,
          inatObservationCount,
          habitatBiomes,
        }
      : null;

  // 4. Grounded outbound database links
  const externalLinks: DossierExternalLink[] = [];

  const mediaWikiUrl =
    taxon.media?.sourcePageUrl &&
    taxon.media.sourcePageUrl.startsWith('https://en.wikipedia.org/wiki/')
      ? taxon.media.sourcePageUrl
      : undefined;
  const wikiUrl =
    enrichment?.wikipediaUrl ??
    mediaWikiUrl ??
    (isSeedNode || wikiExtractRaw
      ? taxon.id === 'luca'
        ? 'https://en.wikipedia.org/wiki/Last_universal_common_ancestor'
        : `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanSciName.replace(/\s+/g, '_'))}`
      : undefined);

  if (wikiUrl) {
    externalLinks.push({
      id: 'wikipedia',
      label: 'Wikipedia',
      subtitle: 'Encyclopedia entry (CC BY-SA)',
      url: wikiUrl,
    });
  }

  const pbdbNo = taxon.pbdbTaxonNo ?? canonicalClade?.pbdbTaxonNo;
  if (typeof pbdbNo === 'number' && Number.isFinite(pbdbNo) && pbdbNo > 0) {
    externalLinks.push({
      id: 'pbdb',
      label: 'Paleobiology Database',
      subtitle: `PBDB Taxon #${pbdbNo}`,
      url: `https://paleobiodb.org/classic/basicTaxonInfo?taxon_no=taxon:${pbdbNo}`,
    });
  } else if (
    taxon.isExtinct ||
    pbdbOccurrenceCount !== null ||
    pbdbChildTaxaCount !== null ||
    localities.length > 0 ||
    canonicalClade !== null
  ) {
    externalLinks.push({
      id: 'pbdb',
      label: 'Paleobiology Database',
      subtitle: 'Fossil occurrences & stratigraphy',
      url: `https://paleobiodb.org/classic/checkTaxonInfo?taxon_name=${encodeURIComponent(cleanSciName)}`,
    });
  }

  const ottId = taxon.ottId ?? canonicalClade?.ottId;
  if (typeof ottId === 'number' && Number.isFinite(ottId) && ottId > 0) {
    externalLinks.push({
      id: 'otol',
      label: 'Open Tree of Life',
      subtitle: `OTT ID #${ottId}`,
      url: `https://tree.opentreeoflife.org/taxonomy/browse?id=${ottId}`,
    });
  }

  const gbifKey = enrichment?.gbifKey;
  if (typeof gbifKey === 'number' && Number.isFinite(gbifKey) && gbifKey > 0) {
    externalLinks.push({
      id: 'gbif',
      label: 'GBIF Backbone',
      subtitle: `Species Key #${gbifKey}`,
      url: `https://www.gbif.org/species/${gbifKey}`,
    });
  }

  const inatId = enrichment?.inatId;
  if (typeof inatId === 'number' && Number.isFinite(inatId) && inatId > 0) {
    externalLinks.push({
      id: 'inaturalist',
      label: 'iNaturalist',
      subtitle: inatObservationCount
        ? `${inatObservationCount.toLocaleString('en-US')} observations`
        : `Taxon #${inatId}`,
      url: `https://www.inaturalist.org/taxa/${inatId}`,
    });
  }

  return {
    leadSummary,
    extendedOverview,
    deepTime,
    traitsAndBiodiversity,
    externalLinks,
  };
}
