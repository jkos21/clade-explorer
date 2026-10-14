import type { CladeNode, PaleoLocality } from '../types/lineage.ts';
import { CANONICAL_CLADES, SEED_PALEO_LOCALITIES } from './canonicalSplits.ts';

/**
 * Extended Hominin, Megafauna & Paleozoic Landmarks:
 * Adds Denisovans (Homo denisova / Homo longi), Homo heidelbergensis, Homo floresiensis ("The Hobbit"),
 * Homo habilis, Gorilla gorilla, Woolly Mammoth (Mammuthus primigenius), Megalodon (Otodus megalodon),
 * and Cambrian Trilobite (Paradoxides), and wires their parent/child/sister relationships into CANONICAL_CLADES.
 */

const EXTENDED_RAW_CLADES: Omit<CladeNode, 'childIds' | 'sisterCladeIds'>[] = [
  {
    id: 'genus_paradoxides',
    scientificName: 'Paradoxides (Trilobita)',
    commonName: 'Giant Cambrian Trilobite (Marine Arthropoda)',
    rank: 'genus',
    parentId: 'phylum_arthropoda',
    extinct: true,
    diagnosticTraits: [
      'Three-lobed calcified dorsal exoskeleton (cephalon, segmented thorax, pygidium)',
      'Compound calcite crystal eyes — the earliest complex visual system in the fossil record',
    ],
    diet: 'detritivore',
    stratigraphy: {
      era: 'Paleozoic',
      period: 'Cambrian',
      epoch: 'Miaolingian',
      stage: 'Drumian',
      earlyAgeMa: 509.0,
      lateAgeMa: 497.0,
      icsColorHex: '#7FA056',
    },
    paleogeographySummary: 'Avalonian and Gondwanan continental shelves (Newfoundland, Bohemia, Wales, Morocco).',
    presetCategory: 'Early Paleozoic (Cambrian–Devonian)',
    presetLabel: '🪲 Paradoxides (505 Ma — Giant Cambrian Trilobite)',
  },
  {
    id: 'species_otodus_megalodon',
    scientificName: 'Otodus megalodon',
    commonName: 'Megalodon (Giant Neogene Mackerel Shark)',
    rank: 'species',
    parentId: 'subphylum_vertebrata',
    extinct: true,
    diagnosticTraits: [
      '15–20 meter apex marine macropredator with 18-cm serrated triangular teeth',
      'Estimated bite force of 108,000–182,000 Newtons tailored for hunting Miocene–Pliocene cetaceans',
    ],
    diet: 'hypercarnivore',
    stratigraphy: {
      era: 'Cenozoic',
      period: 'Paleogene-Neogene',
      epoch: 'Miocene–Pliocene',
      stage: 'Burdigalian–Piacenzian',
      earlyAgeMa: 23.0,
      lateAgeMa: 3.6,
      icsColorHex: '#FFFF00',
    },
    paleogeographySummary: 'Cosmopolitan warm-temperate and tropical oceans prior to the closure of the Central American Seaway.',
    presetCategory: 'Cenozoic & Modern Extant',
    presetLabel: '🦈 Otodus megalodon (15 Ma — Giant Miocene Shark)',
  },
  {
    id: 'species_mammuthus_primigenius',
    scientificName: 'Mammuthus primigenius',
    commonName: 'Woolly Mammoth (Pleistocene Elephantid Proboscidean)',
    rank: 'species',
    parentId: 'class_mammalia',
    extinct: true,
    diagnosticTraits: [
      'Dense two-layered fur coat, small frostbite-resistant ears, and cold-adapted hemoglobin substitutions',
      '4-meter curved tusks and high-crowned lamellar molar plates for grinding abrasive mammoth-steppe grasses',
    ],
    diet: 'herbivore',
    stratigraphy: {
      era: 'Cenozoic',
      period: 'Quaternary-Modern',
      epoch: 'Pleistocene–Holocene',
      stage: 'Chibanian–Meghalayan',
      earlyAgeMa: 0.4,
      lateAgeMa: 0.004,
      icsColorHex: '#FFF2AE',
    },
    paleogeographySummary: 'Circumpolar Mammoth Steppe across Eurasia and Beringia/North America (surviving on Wrangel Island until ~4,000 years ago).',
    presetCategory: 'Cenozoic & Modern Extant',
    presetLabel: '🦣 Mammuthus primigenius (0.1 Ma — Woolly Mammoth)',
  },
  {
    id: 'genus_gorilla',
    scientificName: 'Gorilla (Gorilla gorilla)',
    commonName: 'Gorillas (African Great Ape Sister Tribe Gorillini)',
    rank: 'genus',
    parentId: 'family_hominidae',
    extinct: false,
    diagnosticTraits: [
      'Largest living primates (up to 200+ kg) with prominent sagittal crest for foliovorous jaw musculature',
      'Knuckle-walking terrestrial quadrupedality',
    ],
    diet: 'herbivore',
    stratigraphy: {
      era: 'Cenozoic',
      period: 'Paleogene-Neogene',
      epoch: 'Miocene–Holocene',
      stage: 'Modern',
      earlyAgeMa: 8.5,
      lateAgeMa: 0.0,
      icsColorHex: '#FEF2E0',
    },
    paleogeographySummary: 'Tropical montane and lowland rainforests of Equatorial Africa.',
  },
  {
    id: 'species_homo_habilis',
    scientificName: 'Homo habilis',
    commonName: 'Early Stone-Tool Maker ("Handy Man")',
    rank: 'species',
    parentId: 'genus_homo',
    extinct: true,
    diagnosticTraits: [
      'Oldowan pebble-core stone tool culture (~2.4–1.4 Ma)',
      'Expanded braincase (~610 cc) and reduced postcanine tooth size relative to Australopithecus',
    ],
    diet: 'omnivore',
    stratigraphy: {
      era: 'Cenozoic',
      period: 'Quaternary-Modern',
      epoch: 'Early Pleistocene',
      stage: 'Gelasian–Calabrian',
      earlyAgeMa: 2.4,
      lateAgeMa: 1.4,
      icsColorHex: '#FFF2AE',
    },
    paleogeographySummary: 'Olduvai Gorge (Tanzania) and Lake Turkana (Kenya), East Africa.',
  },
  {
    id: 'species_homo_floresiensis',
    scientificName: 'Homo floresiensis',
    commonName: 'Insular Dwarf Hominin ("The Hobbit" of Flores)',
    rank: 'species',
    parentId: 'genus_homo',
    extinct: true,
    diagnosticTraits: [
      '1.06-meter stature evolved via island dwarfism alongside pygmy Stegodon elephants and giant Komodo dragons',
      'Manufactured stone tools and hunted on Flores Island until ~50,000 years ago',
    ],
    diet: 'omnivore',
    stratigraphy: {
      era: 'Cenozoic',
      period: 'Quaternary-Modern',
      epoch: 'Late Pleistocene',
      stage: 'Late Pleistocene',
      earlyAgeMa: 0.19,
      lateAgeMa: 0.05,
      icsColorHex: '#FFF2AE',
    },
    paleogeographySummary: 'Liang Bua limestone cave on the island of Flores, Wallacea (Indonesia).',
  },
  {
    id: 'species_homo_heidelbergensis',
    scientificName: 'Homo heidelbergensis',
    commonName: 'Middle Pleistocene Ancestor of Denisovans, Neanderthals & Modern Humans',
    rank: 'species',
    parentId: 'genus_homo',
    extinct: true,
    diagnosticTraits: [
      'Large braincase (~1,200–1,300 cc) with prominent double-arched supraorbital brow ridge',
      'Crafted aerodynamic wooden throwing spears (Schöningen spears, ~300 ka) and hunted cooperative big game',
    ],
    diet: 'omnivore',
    stratigraphy: {
      era: 'Cenozoic',
      period: 'Quaternary-Modern',
      epoch: 'Middle Pleistocene',
      stage: 'Chibanian',
      earlyAgeMa: 0.7,
      lateAgeMa: 0.2,
      icsColorHex: '#FFF2AE',
    },
    paleogeographySummary:
      'Africa and Eurasia; Eurasian populations diverged into Neanderthals (West) and Denisovans (East), while African populations gave rise to Homo sapiens.',
  },
  {
    id: 'species_homo_denisova',
    scientificName: 'Homo denisova (Denisovans / Homo longi)',
    commonName: 'Denisovans (Asian Sister Lineage to Neanderthals & Interbreeding Cousin of Modern Humans)',
    rank: 'species',
    parentId: 'genus_homo',
    extinct: true,
    diagnosticTraits: [
      'First hominin lineage discovered directly from ancient DNA (2010) extracted from a juvenile finger bone (Denisova 3) in Siberia',
      'Robust mandibles with giant three-rooted molars (Xiahe mandible on the Tibetan Plateau & Penghu 1 off Taiwan); linked to the Harbin "Dragon Man" (Homo longi) cranium',
      'Evolved the EPAS1 high-altitude hypoxia gene variant on the 3,280-meter Tibetan Plateau and passed it to modern Tibetans via interbreeding',
      'Interbred with both Neanderthals (including "Denny", a first-generation Neanderthal-mother / Denisovan-father hybrid) and early modern humans (contributing 4–6% of the genome of modern Melanesians, Papuans, and Indigenous Australians)',
    ],
    diet: 'omnivore',
    stratigraphy: {
      era: 'Cenozoic',
      period: 'Quaternary-Modern',
      epoch: 'Middle–Late Pleistocene',
      stage: 'Chibanian–Late Pleistocene',
      earlyAgeMa: 0.35,
      lateAgeMa: 0.03,
      icsColorHex: '#38bdf8',
    },
    paleogeographySummary:
      'Ranged from subarctic Denisova Cave (Altai Mountains, Siberia) across the high-altitude Tibetan Plateau (Baishiya Karst Cave, 3,280 m) to subtropical Laos (Tam Ngu Hao 2), Taiwan (Penghu Channel), and Island Southeast Asia.',
    presetCategory: 'Cenozoic & Modern Extant',
    presetLabel: '🧬 Homo denisova (0.3–0.03 Ma — Denisovans)',
  },
];

const EXTENDED_LOCALITIES: PaleoLocality[] = [
  {
    occurrenceId: 'seed_denisova_cave',
    taxonName: 'Homo denisova (Denisovans)',
    cladeId: 'species_homo_denisova',
    modernLat: 51.4,
    modernLng: 84.7,
    paleoLat: 51.4,
    paleoLng: 84.7,
    ageMa: 0.12,
    formation: 'Denisova Cave (Altai Mountains, Siberia)',
    paleoContinent: 'Eurasia',
  },
  {
    occurrenceId: 'seed_baishiya_xiahe',
    taxonName: 'Homo denisova (Xiahe Mandible)',
    cladeId: 'species_homo_denisova',
    modernLat: 35.4,
    modernLng: 102.6,
    paleoLat: 35.4,
    paleoLng: 102.6,
    ageMa: 0.16,
    formation: 'Baishiya Karst Cave (Tibetan Plateau, 3,280 m)',
    paleoContinent: 'Eurasia',
  },
];

let registered = false;

export function registerExtendedTaxa(): void {
  if (registered) return;
  registered = true;

  // Ensure Neanderthals also have a preset chip in the ribbon
  if (CANONICAL_CLADES['species_homo_neanderthalensis']) {
    CANONICAL_CLADES['species_homo_neanderthalensis'].presetCategory = 'Cenozoic & Modern Extant';
    CANONICAL_CLADES['species_homo_neanderthalensis'].presetLabel =
      '🔥 Homo neanderthalensis (0.4–0.04 Ma — Neanderthals)';
  }

  for (const raw of EXTENDED_RAW_CLADES) {
    if (!CANONICAL_CLADES[raw.id]) {
      CANONICAL_CLADES[raw.id] = {
        ...raw,
        childIds: [],
        sisterCladeIds: [],
      };
      const parent = raw.parentId ? CANONICAL_CLADES[raw.parentId] : undefined;
      if (parent && !parent.childIds.includes(raw.id)) {
        parent.childIds.push(raw.id);
      }
    }
  }

  // Recompute sisterCladeIds for all modified parent groups
  for (const parent of Object.values(CANONICAL_CLADES)) {
    if (parent.childIds.length > 1) {
      for (const childId of parent.childIds) {
        if (CANONICAL_CLADES[childId]) {
          CANONICAL_CLADES[childId].sisterCladeIds = parent.childIds.filter((id) => id !== childId);
        }
      }
    }
  }

  for (const loc of EXTENDED_LOCALITIES) {
    if (!SEED_PALEO_LOCALITIES.some((l) => l.occurrenceId === loc.occurrenceId)) {
      SEED_PALEO_LOCALITIES.push(loc);
    }
  }
}
