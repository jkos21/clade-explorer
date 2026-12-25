import type { ExtinctionInferenceInput, TaxonNode } from './contracts.ts';

/**
 * Curated set of lowercase extinct clades, families, orders, and genera
 * that online registries (such as GBIF Backbone Taxonomy) often return with
 * `extinct: false` or omitted. Ported from mobile `TaxonomyDatabase.kt`.
 */
export const KNOWN_EXTINCT_CLADES_AND_GENERA: ReadonlySet<string> = new Set<string>([
  // Avialae / Stem-birds & Dinosaurs
  'archaeopteryx',
  'archaeopterygidae',
  'archaeopterygiformes',
  'enantiornithes',
  'hesperornithes',
  'hesperornithiformes',
  'hesperornis',
  'ichthyornithes',
  'ichthyornithiformes',
  'ichthyornis',
  'confuciusornis',
  'confuciusornithidae',
  'jeholornis',
  'anchiornis',
  'xiaotingia',
  'microraptor',
  'deinonychus',
  'utahraptor',
  'achillobator',
  'austroraptor',
  'dromaeosauridae',
  'troodontidae',
  'troodon',
  'stenonychosaurus',
  'tyrannosauridae',
  'tyrannosauroidea',
  'tarbosaurus',
  'albertosaurus',
  'gorgosaurus',
  'daspletosaurus',
  'allosauridae',
  'allosaurus',
  'carcharodontosauridae',
  'carcharodontosaurus',
  'giganotosaurus',
  'spinosauridae',
  'spinosaurus',
  'baryonyx',
  'suchomimus',
  'abelisauridae',
  'carnotaurus',
  'majungasaurus',
  'ceratosauria',
  'ceratosaurus',
  'compsognathidae',
  'compsognathus',
  'sinosauropteryx',
  'coelophysidae',
  'coelophysis',
  'dilophosauridae',
  'dilophosaurus',
  'oviraptoridae',
  'oviraptor',
  'citipati',
  'caudipteryx',
  'therizinosauridae',
  'therizinosaurus',
  'ornithomimidae',
  'ornithomimosauria',
  'gallimimus',
  'struthiomimus',
  'sauropodomorpha',
  'sauropoda',
  'prosauropoda',
  'plateosauridae',
  'plateosaurus',
  'brachiosauridae',
  'brachiosaurus',
  'giraffatitan',
  'diplodocidae',
  'diplodocus',
  'apatosaurus',
  'brontosaurus',
  'titanosauria',
  'argentinosaurus',
  'patagotitan',
  'dreadnoughtus',
  'saltasaurus',
  'camarasauridae',
  'camarasaurus',
  'mamenchisauridae',
  'mamenchisaurus',
  'ornithischia',
  'ceratopsidae',
  'ceratopsia',
  'protoceratopsidae',
  'protoceratops',
  'psittacosauridae',
  'psittacosaurus',
  'styracosaurus',
  'centrosaurus',
  'chasmosaurus',
  'pachyrhinosaurus',
  'pachycephalosauria',
  'pachycephalosauridae',
  'pachycephalosaurus',
  'stygimoloch',
  'stegosauria',
  'stegosauridae',
  'stegosaurus',
  'kentrosaurus',
  'huayangosaurus',
  'ankylosauria',
  'ankylosauridae',
  'ankylosaurus',
  'euoplocephalus',
  'nodosauridae',
  'edmontonia',
  'borealopelta',
  'hadrosauridae',
  'parasaurolophus',
  'edmontosaurus',
  'maiasaura',
  'corythosaurus',
  'lambeosaurus',
  'iguanodontia',
  'iguanodontidae',
  'iguanodon',
  'camptosaurus',
  'dryosauridae',
  'heterodontosauridae',
  // Pterosaurs, Marine Reptiles & Non-mammalian Synapsids
  'pterosauria',
  'pterodactyloidea',
  'pterodactylus',
  'pteranodontidae',
  'pteranodon',
  'azhdarchidae',
  'quetzalcoatlus',
  'hatzegopteryx',
  'rhamphorhynchidae',
  'rhamphorhynchus',
  'dimorphodontidae',
  'dimorphodon',
  'tapejaridae',
  'tapejara',
  'ornithocheiridae',
  'ichthyosauria',
  'ichthyosauridae',
  'ichthyosaurus',
  'ophthalmosaurus',
  'shonisaurus',
  'temnodontosaurus',
  'plesiosauria',
  'plesiosauridae',
  'plesiosaurus',
  'elasmosauridae',
  'elasmosaurus',
  'pliosauroidea',
  'pliosauridae',
  'liopleurodon',
  'kronosaurus',
  'pliosaurus',
  'mosasauridae',
  'mosasaurus',
  'tylosaurus',
  'platecarpus',
  'prognathodon',
  'nothosauria',
  'nothosaurus',
  'placodontia',
  'placodus',
  'phytosauria',
  'rauisuchia',
  'aetosauria',
  'pelycosauria',
  'sphenacodontidae',
  'dimetrodon',
  'edaphosauridae',
  'edaphosaurus',
  'gorgonopsia',
  'gorgonops',
  'inostrancevia',
  'dicynodontia',
  'lystrosaurus',
  'placerias',
  'cynognathus',
  'thrinaxodon',
  // Paleozoic & Prehistoric Marine Life / Stem-Tetrapods
  'trilobita',
  'phacopida',
  'ptychopariida',
  'redlichiida',
  'asaphida',
  'agnostida',
  'lichida',
  'odontopleurida',
  'proetida',
  'corynexochida',
  'harpetida',
  'olenellina',
  'paradoxides',
  'phacops',
  'calymene',
  'elrathia',
  'isotelus',
  'olenellus',
  'radiodonta',
  'dinocaridida',
  'anomalocarididae',
  'opabinia',
  'hallucigenia',
  'wiwaxia',
  'marrella',
  'eurypterida',
  'eurypterus',
  'jaekelopterus',
  'pterygotus',
  'mixopterus',
  'ammonoidea',
  'ammonitida',
  'ceratitida',
  'goniatitida',
  'baculites',
  'belemnoidea',
  'belemnitida',
  'orthocerida',
  'endocerida',
  'graptolithina',
  'conodonta',
  'placodermi',
  'arthrodira',
  'dunkleosteus',
  'antiarchi',
  'bothriolepis',
  'acanthodii',
  'ostracodermi',
  'elpistostegalia',
  'elpistostege',
  'panderichthys',
  'eusthenopteron',
  'hyneria',
  'acanthostega',
  'ichthyostega',
  'temnospondyli',
  'eryops',
  'mastodonsaurus',
  'diplocaulus',
  'seymouria',
  'diadectes',
  'otodontidae',
  'carcharocles',
  'helicoprion',
  'stethacanthus',
  'xenacanthida',
  // Cenozoic Megafauna, Extinct Sloths, Hominins & Prehistoric Birds/Mammals
  'megatheriidae',
  'megatherioidea',
  'megalonychidae',
  'mylodontidae',
  'nothrotheriidae',
  'scelidotheriidae',
  'scelidotherium',
  'glossotherium',
  'lestodon',
  'paramylodon',
  'nothrotherium',
  'glyptodontinae',
  'glyptodontidae',
  'glyptodon',
  'doedicurus',
  'pampatheriidae',
  'machairodontinae',
  'homotherium',
  'megantereon',
  'xenosmilus',
  'nimravidae',
  'barbourofelidae',
  'hyaenodonta',
  'hyaenodon',
  'creodonta',
  'mesonychia',
  'andrewsarchus',
  'entelodontidae',
  'daeodon',
  'archaeotherium',
  'paraceratherium',
  'indricotheriinae',
  'elasmotherium',
  'coelodonta',
  'chalicotheriidae',
  'chalicotherium',
  'moropus',
  'macrauchenia',
  'litopterna',
  'toxodon',
  'notoungulata',
  'uintatherium',
  'dinocerata',
  'arsinoitherium',
  'embrithopoda',
  'mammutidae',
  'mammut',
  'gomphotheriidae',
  'gomphotherium',
  'stegodontidae',
  'stegodon',
  'deinotheriidae',
  'deinotherium',
  'platybelodon',
  'palaeoloxodon',
  'megaloceros',
  'arctodus',
  'thylacosmilus',
  'thylacoleonidae',
  'thylacoleo',
  'diprotodontidae',
  'diprotodon',
  'procoptodon',
  'palorchestes',
  'thylacinidae',
  'thylacinus',
  'dromornithidae',
  'genyornis',
  'dinornithiformes',
  'dinornithidae',
  'dinornis',
  'aepyornithidae',
  'aepyornis',
  'phorusrhacidae',
  'titanis',
  'kelenken',
  'phorusrhacos',
  'teratornithidae',
  'argentavis',
  'pelagornithidae',
  'pelagornis',
  'hydrodamalis',
  'pinguinus',
  'ectopistes',
  'pezophaps',
  'paranthropus',
  'ardipithecus',
  'sahelanthropus',
  'orrorin',
  'kenyanthropus',
  'gigantopithecus',
  'dryopithecus',
  'sivapithecus',
  'proconsul',
  'pliopithecus',
  'aegyptopithecus',
  'adapiformes',
  'omomyiformes',
  'plesiadapiformes',
  'purgatorius',
  'multituberculata',
  'morganucodon',
  'basilosauridae',
  'basilosaurus',
  'dorudon',
  'pakicetidae',
  'pakicetus',
  'ambulocetidae',
  'ambulocetus',
  'protocetidae',
  'rodhocetus',
  'indohyus',
  'meiolaniidae',
  'meiolania',
  'titanoboa',
  // Extinct Plants
  'rhyniophyta',
  'rhynia',
  'cooksoniaceae',
  'horneophyton',
  'aglaophyton',
  'lepidodendrales',
  'lepidodendron',
  'sigillaria',
  'calamites',
  'cordaitales',
  'cordaites',
  'glossopteridales',
  'glossopteris',
  'bennettitales',
  'archaeopteris',
]);

/**
 * Known extinct species belonging to otherwise extant genera (e.g. Homo, Panthera, Ursus, Equus).
 */
export const KNOWN_EXTINCT_SPECIES_NAMES: ReadonlySet<string> = new Set<string>([
  'homo neanderthalensis',
  'homo erectus',
  'homo habilis',
  'homo floresiensis',
  'homo luzonensis',
  'homo heidelbergensis',
  'homo naledi',
  'homo ergaster',
  'homo rudolfensis',
  'homo antecessor',
  'homo longi',
  'homo bodoensis',
  'homo cepranensis',
  'homo gautengensis',
  'homo tsaichangensis',
  'homo denisova',
  'homo rhodesiensis',
  'homo georgicus',
  'homo helmei',
  'homo njarasensis',
  'panthera spelaea',
  'panthera atrox',
  'panthera fossilis',
  'canis dirus',
  'aenocyon dirus',
  'ursus spelaeus',
  'bos primigenius',
  'equus scotti',
  'equus occidentalis',
  'elephas falconeri',
  'elephas antiquus',
]);

/**
 * Obsolete pre-Darwinian typological categories and hoax/non-valid names that
 * remain indexed as "ACCEPTED" in legacy nomenclatural registries ingested by GBIF.
 */
export const SUPPRESSED_INVALID_TAXON_NAMES: ReadonlySet<string> = new Set<string>([
  'homo afer',
  'homo americanus',
  'homo asiaticus',
  'homo europaeus',
  'homo ferus',
  'homo monstrosus',
  'homo troglodytes',
  'homo stultae',
  'homo sapiens afer',
  'homo sapiens americanus',
  'homo sapiens asiaticus',
  'homo sapiens europaeus',
  'homo sapiens ferus',
  'homo sapiens monstrosus',
  'homo sapiens cognatus',
]);

const OPEN_NOMENCLATURE_TOKENS: ReadonlySet<string> = new Set<string>([
  'sp',
  'sp.',
  'spp',
  'spp.',
  'spec',
  'spec.',
  'cf',
  'cf.',
  'aff',
  'aff.',
  'indet',
  'indet.',
  'incertae',
  'sedis',
  'unidentified',
  'environmental',
  'bold',
]);

const HYBRID_X_TOKEN_REGEX = /^[a-z-]+\s+(?:[a-z-]+\s+)?x\s+[a-z-]+$/i;
const PARENTHETICAL_SUBGENUS_REGEX = /\([A-Za-z]+\)/;

/**
 * Rejects suppressed invalid/hoax names, reticulate interspecific hybrids,
 * open-nomenclature placeholders, numeric barcode/cluster IDs, and parenthetical subgenera.
 */
export function isInvalidOrNonCladisticTaxonName(scientificName: string): boolean {
  const trimmed = scientificName.trim();
  if (!trimmed) return true;

  const norm = trimmed.replace(/\s+/g, ' ').toLowerCase();
  if (norm === 'luca' || norm.startsWith('luca ')) {
    return false;
  }

  if (SUPPRESSED_INVALID_TAXON_NAMES.has(norm)) {
    return true;
  }

  if (trimmed.includes('\u00d7') || HYBRID_X_TOKEN_REGEX.test(trimmed)) {
    return true;
  }

  if (/\d/.test(trimmed) || PARENTHETICAL_SUBGENUS_REGEX.test(trimmed)) {
    return true;
  }

  const tokens = norm.split(' ');
  for (const token of tokens) {
    if (OPEN_NOMENCLATURE_TOKENS.has(token)) {
      return true;
    }
  }

  return false;
}

/**
 * Synonym mappings bridging online registries (iNaturalist / GBIF) onto seed nodes.
 */
export const SCIENTIFIC_SYNONYMS: Readonly<Record<string, string>> = {
  animalia: 'metazoa',
  plantae: 'viridiplantae',
  biota: 'cellular-organisms',
  life: 'cellular-organisms',
  'cellular organisms': 'cellular-organisms',
  eubacteria: 'bacteria',
  archaebacteria: 'archaea',
  cyanobacteria: 'cyanobacteria',
  cyanobacteriota: 'cyanobacteria',
};

const PREHISTORIC_EPOCH_REGEX =
  /\blived (in|during) the (late |early |middle )?(cambrian|ordovician|silurian|devonian|carboniferous|permian|triassic|jurassic|cretaceous|paleogene|paleocene|eocene|oligocene|miocene|pliocene|pleistocene)\b/;

const EXTINCT_DESCRIPTION_PHRASES: readonly string[] = [
  'is an extinct',
  'was an extinct',
  'are an extinct',
  'were an extinct',
  'extinct genus',
  'extinct species',
  'extinct clade',
  'extinct family',
  'extinct order',
  'extinct suborder',
  'extinct class',
  'genus of extinct',
  'family of extinct',
  'went extinct',
  'became extinct',
  'died out',
  'known only from fossil',
  'fossil genus',
  'fossil species',
  'bird-like dinosaur',
  'non-avian dinosaur',
  'theropod dinosaur',
  'sauropod dinosaur',
  'ornithischian dinosaur',
  'ceratopsian dinosaur',
];

const LIVING_FOSSIL_GUARD_PHRASES: readonly string[] = [
  'living fossil',
  'thought to be extinct',
  'believed to be extinct',
  'extinct relatives',
  'extinct members',
];

export interface ExtinctionInferenceIndex {
  readonly seedById: ReadonlyMap<string, TaxonNode>;
  readonly seedByScientificName: ReadonlyMap<string, TaxonNode>;
  readonly extantSeedGenera: ReadonlySet<string>;
  readonly knownExtinctSeedGenera: ReadonlyMap<string, TaxonNode>;
  readonly knownExtinctCladesAndGenera: ReadonlySet<string>;
}

/**
 * Checks common name and description/extract for clear paleontological extinction phrasing,
 * while guarding against false positives like "living fossil" or "extinct relatives".
 */
export function hasUnmistakableExtinctText(
  commonName: string | null | undefined,
  description: string | null | undefined,
): boolean {
  const lowerCommon = (commonName ?? '').trim().toLowerCase();
  const lowerDesc = (description ?? '').trim().toLowerCase();

  if (lowerCommon.includes('not extinct') || lowerDesc.includes('not extinct')) {
    return false;
  }

  for (const guard of LIVING_FOSSIL_GUARD_PHRASES) {
    if (lowerCommon.includes(guard) || lowerDesc.includes(guard)) {
      return false;
    }
  }

  if (lowerCommon.includes('extinct')) {
    return true;
  }

  if (!lowerDesc) return false;

  for (const phrase of EXTINCT_DESCRIPTION_PHRASES) {
    if (lowerDesc.includes(phrase)) {
      return true;
    }
  }

  return PREHISTORIC_EPOCH_REGEX.test(lowerDesc);
}

/**
 * Precomputes lookup indices from seed taxa for fast extinction inference and normalization.
 */
export function buildExtinctionInferenceIndex(
  seedTaxa: readonly TaxonNode[],
): ExtinctionInferenceIndex {
  const seedById = new Map<string, TaxonNode>();
  const seedByScientificName = new Map<string, TaxonNode>();
  const extantSeedGenera = new Set<string>();
  const knownExtinctSeedGenera = new Map<string, TaxonNode>();
  const combinedExtinctNames = new Set<string>(KNOWN_EXTINCT_CLADES_AND_GENERA);

  for (const seed of seedTaxa) {
    seedById.set(seed.id, seed);
    const normSci = seed.scientificName.trim().toLowerCase();
    if (normSci && !seedByScientificName.has(normSci)) {
      seedByScientificName.set(normSci, seed);
    }

    if (
      !seed.isExtinct &&
      (seed.rank === 'species' || seed.rank === 'subspecies' || seed.rank === 'genus')
    ) {
      const genus = normSci.split(/\s+/)[0] ?? '';
      if (genus) {
        extantSeedGenera.add(genus);
      }
    }
  }

  for (const seed of seedTaxa) {
    if (!seed.isExtinct || seed.id === 'luca') continue;
    const normSci = seed.scientificName.trim().toLowerCase();
    if (normSci) {
      combinedExtinctNames.add(normSci);
    }
    const parts = normSci.split(/\s+/).filter(Boolean);
    if (parts.length >= 2 || seed.rank === 'genus') {
      const genus = parts[0] ?? '';
      if (genus && !extantSeedGenera.has(genus) && !knownExtinctSeedGenera.has(genus)) {
        knownExtinctSeedGenera.set(genus, seed);
        combinedExtinctNames.add(genus);
      }
    }
  }

  return {
    seedById,
    seedByScientificName,
    extantSeedGenera,
    knownExtinctSeedGenera,
    knownExtinctCladesAndGenera: combinedExtinctNames,
  };
}

function findSeedByName(
  scientificName: string,
  index: ExtinctionInferenceIndex,
): TaxonNode | null {
  const norm = scientificName.trim().toLowerCase();
  if (!norm) return null;
  const synId = SCIENTIFIC_SYNONYMS[norm];
  if (synId) {
    const synSeed = index.seedById.get(synId);
    if (synSeed) return synSeed;
  }
  return index.seedByScientificName.get(norm) ?? null;
}

/**
 * Infers whether a taxon is extinct using curated seed records, paleontological clade/genus knowledge,
 * binomial genus inheritance, parent/ancestor clade extinction inheritance, and textual fossil markers.
 */
export function inferIsExtinctFromIndex(
  input: ExtinctionInferenceInput,
  index: ExtinctionInferenceIndex,
  resolveNode: (id: string) => TaxonNode | null,
): boolean {
  const normSci = input.scientificName.trim().toLowerCase();
  const explicitExtinct = Boolean(input.explicitExtinct);
  if (!normSci) return explicitExtinct;

  // 1. Authoritative seed check first (protects extant seed clades like Aves, Theropoda, Dinosauria, Ginkgo)
  const seed = findSeedByName(normSci, index);
  if (seed) {
    return seed.isExtinct;
  }

  if (explicitExtinct) return true;

  // 2. Direct match in known extinct clades, families, genera, or species
  if (
    index.knownExtinctCladesAndGenera.has(normSci) ||
    KNOWN_EXTINCT_SPECIES_NAMES.has(normSci)
  ) {
    return true;
  }

  // 3. Binomial / trinomial genus check
  const genusToken = (normSci.split(/\s+/)[0] ?? '').trim();
  if (genusToken && !index.extantSeedGenera.has(genusToken)) {
    if (
      index.knownExtinctSeedGenera.has(genusToken) ||
      index.knownExtinctCladesAndGenera.has(genusToken)
    ) {
      return true;
    }
  }

  // 4. Hierarchy names from GBIF / iNaturalist
  if (input.hierarchyNames) {
    for (const hName of input.hierarchyNames) {
      const normH = hName.trim().toLowerCase();
      if (!normH) continue;
      const hSeed = findSeedByName(normH, index);
      if (hSeed && !hSeed.isExtinct) continue;
      if (index.knownExtinctCladesAndGenera.has(normH)) return true;
    }
  }

  // 5. Downward clade extinction inheritance (skipping LUCA)
  if (input.parentId) {
    const pNode = resolveNode(input.parentId);
    if (pNode && pNode.id !== 'luca' && pNode.isExtinct) {
      return true;
    }
  }

  if (input.ancestorPathIds) {
    for (const ancId of input.ancestorPathIds) {
      const aNode = resolveNode(ancId);
      if (aNode && aNode.id !== 'luca' && aNode.isExtinct) {
        return true;
      }
    }
  }

  // 6. Unmistakable fossil / extinct markers in common name or description
  if (hasUnmistakableExtinctText(input.commonName, input.description)) {
    return true;
  }

  return false;
}

const GENERIC_PREHISTORIC_PERIODS: ReadonlySet<string> = new Set<string>([
  'Prehistoric',
  'Prehistoric to Holocene',
  'Prehistoric / Deep Time',
]);

/**
 * Normalizes a TaxonNode's extinction status and ensures its temporalRange, geologicalPeriod,
 * and extinctionTime reflect prehistoric/extinct status rather than "Extant (Living)" or "Holocene (Present)".
 */
export function normalizeTaxonExtinctionWithIndex(
  taxon: TaxonNode,
  index: ExtinctionInferenceIndex,
  resolveNode: (id: string) => TaxonNode | null,
  hierarchyNames?: readonly string[],
): TaxonNode {
  const matchingSeed =
    index.seedById.get(taxon.id) ?? findSeedByName(taxon.scientificName, index);
  if (matchingSeed) {
    if (taxon.isExtinct !== matchingSeed.isExtinct) {
      return {
        ...taxon,
        isExtinct: matchingSeed.isExtinct,
        extinctionTime: matchingSeed.extinctionTime,
        temporalRange: matchingSeed.temporalRange,
        geologicalPeriod: matchingSeed.geologicalPeriod,
      };
    }
    return taxon;
  }

  const shouldBeExtinct = inferIsExtinctFromIndex(
    {
      scientificName: taxon.scientificName,
      commonName: taxon.commonName,
      explicitExtinct: taxon.isExtinct,
      parentId: taxon.parentId,
      ancestorPathIds: taxon.ancestorPathIds,
      hierarchyNames,
      description: taxon.description,
    },
    index,
    resolveNode,
  );

  if (!shouldBeExtinct) return taxon;

  const normSci = taxon.scientificName.trim().toLowerCase();
  const genusToken = (normSci.split(/\s+/)[0] ?? '').trim();

  let refRelative: TaxonNode | null = index.knownExtinctSeedGenera.get(genusToken) ?? null;

  if (!refRelative && taxon.parentId) {
    const parent = resolveNode(taxon.parentId);
    if (parent && parent.isExtinct && parent.id !== 'luca') {
      refRelative = parent;
    }
  }

  if (!refRelative && taxon.ancestorPathIds.length > 0) {
    for (let i = taxon.ancestorPathIds.length - 1; i >= 0; i--) {
      const ancId = taxon.ancestorPathIds[i];
      if (!ancId) continue;
      const anc = resolveNode(ancId);
      if (anc && anc.id !== 'luca' && anc.isExtinct) {
        refRelative = anc;
        break;
      }
    }
  }

  const fixedExtinctionTime =
    taxon.extinctionTime && taxon.extinctionTime.trim().length > 0
      ? taxon.extinctionTime
      : refRelative?.extinctionTime ?? 'Fossil record (Prehistoric)';

  const isGenericExtantRange =
    taxon.temporalRange.trim().length === 0 ||
    taxon.temporalRange.toLowerCase().includes('extant') ||
    taxon.temporalRange === 'Fossil record';

  const fixedTemporalRange = isGenericExtantRange
    ? refRelative?.temporalRange && !refRelative.temporalRange.toLowerCase().includes('extant')
      ? refRelative.temporalRange
      : 'Fossil record'
    : taxon.temporalRange;

  const trimmedGeo = taxon.geologicalPeriod.trim();
  const isGenericHolocenePeriod =
    trimmedGeo.length === 0 ||
    trimmedGeo.toLowerCase().startsWith('holocene') ||
    GENERIC_PREHISTORIC_PERIODS.has(trimmedGeo);

  const fixedGeologicalPeriod = isGenericHolocenePeriod
    ? refRelative?.geologicalPeriod &&
      !refRelative.geologicalPeriod.toLowerCase().startsWith('holocene (present)')
      ? refRelative.geologicalPeriod
      : 'Prehistoric / Deep Time'
    : taxon.geologicalPeriod;

  if (
    taxon.isExtinct === true &&
    taxon.extinctionTime === fixedExtinctionTime &&
    taxon.temporalRange === fixedTemporalRange &&
    taxon.geologicalPeriod === fixedGeologicalPeriod
  ) {
    return taxon;
  }

  return {
    ...taxon,
    isExtinct: true,
    extinctionTime: fixedExtinctionTime,
    temporalRange: fixedTemporalRange,
    geologicalPeriod: fixedGeologicalPeriod,
  };
}

/**
 * Returns true if the URL is null/blank or points to generic Unsplash placeholder photography.
 */
export function isPlaceholderImageUrl(url: string | null | undefined): boolean {
  if (!url || url.trim().length === 0) return true;
  return url.toLowerCase().includes('images.unsplash.com');
}

/**
 * Canonicalizes Wikimedia thumbnail URLs to `https://upload.wikimedia.org/`,
 * rewrites deprecated `/800px-` steps to `/500px-`, and strips query parameters
 * such as `?utm_source=en.wikipedia.org...` so URLs satisfy strict CSP headers.
 */
export function normalizeWikimediaImageUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  let normalized = trimmed;
  if (normalized.startsWith('https://thumb.wikimedia.org/')) {
    normalized = `https://upload.wikimedia.org/${normalized.slice('https://thumb.wikimedia.org/'.length)}`;
  }
  if (normalized.startsWith('https://upload.wikimedia.org/')) {
    normalized = normalized.replace(/(\/thumb\/.+?)\/800px-/, '$1/500px-');
    normalized = normalized.split('?')[0] ?? normalized;
  }
  return normalized;
}
