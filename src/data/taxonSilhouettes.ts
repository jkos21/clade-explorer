import type { CladeNode, TaxonMediaThumbnail } from '../types/lineage.ts';

/**
 * Offline-First CC0 Curated SVG Organism Silhouettes & Anatomical Icons
 * Embedded as self-contained data URIs (`data:image/svg+xml;utf8,...`) so every
 * species, family, and clade tile renders an immediate, scientifically grounded
 * visual thumbnail with zero external network latency and full offline resilience.
 *
 * All inline vector illustrations below are dedicated to the Public Domain (CC0 1.0).
 */

function toSvgDataUri(svgInner: string, accentColor = '#38bdf8'): string {
  const raw = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
    <circle cx="32" cy="32" r="27" fill="${accentColor}" fill-opacity="0.14" stroke="${accentColor}" stroke-opacity="0.38" stroke-width="1.2"/>
    <g fill="${accentColor}" stroke="${accentColor}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
      ${svgInner}
    </g>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(raw)}`;
}

export type ArchetypeKey =
  | 'microbe'
  | 'trilobite'
  | 'insect'
  | 'plant'
  | 'conifer'
  | 'fungus'
  | 'fish'
  | 'tetrapod'
  | 'synapsid'
  | 'xenarthran'
  | 'cetacean'
  | 'mammal'
  | 'primate'
  | 'proboscidean'
  | 'theropod'
  | 'sauropod'
  | 'ornithischian'
  | 'avian'
  | 'reptile'
  | 'shark';

const ARCHETYPE_SVGS: Record<ArchetypeKey, { svg: string; label: string }> = {
  microbe: {
    label: 'CC0 Cellular / Microbial Morphology Vector',
    svg: `
      <circle cx="32" cy="32" r="13" fill-opacity="0.25"/>
      <circle cx="29" cy="29" r="5" fill-opacity="0.7"/>
      <circle cx="37" cy="35" r="2.5"/>
      <path d="M19 32 C14 29, 12 35, 9 32" fill="none" stroke-width="2"/>
      <path d="M45 32 C49 28, 52 36, 55 31" fill="none" stroke-width="2"/>
    `,
  },
  trilobite: {
    label: 'CC0 Paleozoic Arthropod / Trilobite Dorsal Carapace Vector',
    svg: `
      <ellipse cx="32" cy="33" rx="13" ry="16" fill-opacity="0.22"/>
      <path d="M19 25 Q32 16 45 25" fill-opacity="0.45"/>
      <line x1="27" y1="22" x2="27" y2="47" stroke-width="1.6"/>
      <line x1="37" y1="22" x2="37" y2="47" stroke-width="1.6"/>
      <line x1="20" y1="30" x2="44" y2="30"/>
      <line x1="20" y1="35" x2="44" y2="35"/>
      <line x1="22" y1="40" x2="42" y2="40"/>
      <path d="M24 19 Q18 12 14 15" fill="none" stroke-width="1.5"/>
      <path d="M40 19 Q46 12 50 15" fill="none" stroke-width="1.5"/>
    `,
  },
  insect: {
    label: 'CC0 Hexapod / Winged Insect Silhouette Vector',
    svg: `
      <ellipse cx="29" cy="34" rx="8" ry="11" fill-opacity="0.48"/>
      <circle cx="29" cy="21" r="4.2" fill-opacity="0.65"/>
      <path d="M35 28 Q47 16 53 23 Q49 32 37 32 Z" fill-opacity="0.28"/>
      <path d="M36 33 Q47 31 49 38 Q41 42 35 37 Z" fill-opacity="0.22"/>
      <path d="M23 28 Q12 18 14 27 Q18 33 23 32" fill-opacity="0.2"/>
      <line x1="23" y1="31" x2="35" y2="31" stroke="#0f172a" stroke-opacity="0.45" stroke-width="1.4"/>
      <line x1="22" y1="36" x2="36" y2="36" stroke="#0f172a" stroke-opacity="0.45" stroke-width="1.4"/>
      <path d="M27 17 L23 11 M31 17 L35 11" fill="none" stroke-width="1.4"/>
    `,
  },
  plant: {
    label: 'CC0 Vascular Plant / Fan Leaf Silhouette Vector',
    svg: `
      <path d="M32 50 L32 34" fill="none" stroke-width="2.4"/>
      <path d="M32 36 C17 33 13 19 21 14 C27 10 31 16 32 22 C33 16 37 10 43 14 C51 19 47 33 32 36 Z" fill-opacity="0.38"/>
      <path d="M32 35 L22 20 M32 35 L27 17 M32 35 L37 17 M32 35 L42 20" fill="none" stroke-width="1.1"/>
    `,
  },
  conifer: {
    label: 'CC0 Conifer / Giant Sequoia Tree Silhouette Vector',
    svg: `
      <rect x="29" y="42" width="6" height="10" rx="1" fill-opacity="0.72"/>
      <polygon points="32,10 21,26 43,26" fill-opacity="0.5"/>
      <polygon points="32,19 18,35 46,35" fill-opacity="0.42"/>
      <polygon points="32,28 15,44 49,44" fill-opacity="0.38"/>
    `,
  },
  fungus: {
    label: 'CC0 Basidiomycete / Mushroom Sporocarp Vector',
    svg: `
      <path d="M14 31 Q14 15 32 15 Q50 15 50 31 Z" fill-opacity="0.48"/>
      <ellipse cx="32" cy="31" rx="18" ry="3.5" fill-opacity="0.24"/>
      <rect x="27" y="31" width="10" height="18" rx="3" fill-opacity="0.42"/>
      <circle cx="23" cy="23" r="2.2" fill="#0f172a" fill-opacity="0.45"/>
      <circle cx="33" cy="20" r="2" fill="#0f172a" fill-opacity="0.45"/>
      <circle cx="41" cy="24" r="2.1" fill="#0f172a" fill-opacity="0.45"/>
    `,
  },
  fish: {
    label: 'CC0 Gnathostome / Sarcopterygian Finned Vertebrate Vector',
    svg: `
      <path d="M12 32 Q26 20 44 28 L53 21 L50 32 L53 43 L44 36 Q26 44 12 32 Z" fill-opacity="0.35"/>
      <path d="M27 24 L33 17 L36 25" fill-opacity="0.5"/>
      <path d="M26 38 L22 45 L31 40" fill-opacity="0.6"/>
      <circle cx="19" cy="30" r="1.8" fill="#ffffff"/>
    `,
  },
  shark: {
    label: 'CC0 Chondrichthyan / Lamniform Apex Shark Silhouette',
    svg: `
      <path d="M10 33 Q25 22 44 29 L54 20 L49 33 L54 44 L44 36 Q26 42 10 33 Z" fill-opacity="0.4"/>
      <path d="M26 25 L32 14 L36 26 Z" fill-opacity="0.75"/>
      <path d="M24 36 L19 46 L29 38 Z" fill-opacity="0.65"/>
      <circle cx="17" cy="31" r="1.5" fill="#ffffff"/>
    `,
  },
  tetrapod: {
    label: 'CC0 Early Stegocephalian / Amphibian Tetrapod Vector',
    svg: `
      <path d="M13 31 Q24 24 38 28 Q48 30 54 34 Q46 35 38 35 Q24 37 13 31 Z" fill-opacity="0.38"/>
      <path d="M22 35 L19 44 L24 44" fill="none" stroke-width="2.2"/>
      <path d="M36 35 L34 44 L39 44" fill="none" stroke-width="2.2"/>
      <circle cx="18" cy="29" r="1.6" fill="#ffffff"/>
    `,
  },
  synapsid: {
    label: 'CC0 Synapsid / Pelycosaur-Therapsid Sail & Temporal Arch Vector',
    svg: `
      <path d="M14 38 Q26 15 41 36 L14 38 Z" fill-opacity="0.28"/>
      <line x1="22" y1="36" x2="22" y2="25"/>
      <line x1="28" y1="36" x2="28" y2="22"/>
      <line x1="34" y1="36" x2="34" y2="25"/>
      <path d="M11 36 Q25 32 42 37 L53 41 L41 40 L15 40 Z" fill-opacity="0.5"/>
      <line x1="20" y1="40" x2="19" y2="48" stroke-width="2.2"/>
      <line x1="36" y1="40" x2="37" y2="48" stroke-width="2.2"/>
    `,
  },
  xenarthran: {
    label: 'CC0 Arboreal Xenarthran / Sloth Silhouette Vector',
    svg: `
      <line x1="10" y1="22" x2="54" y2="22" stroke-width="2.5" stroke-opacity="0.55"/>
      <path d="M22 33 Q32 28 43 32 Q46 39 39 42 Q28 45 20 39 Q17 35 22 33 Z" fill-opacity="0.48"/>
      <circle cx="20" cy="33" r="4.2" fill-opacity="0.55"/>
      <path d="M24 31 L22 22 M39 31 L42 22" fill="none" stroke-width="2.6"/>
      <path d="M22 22 Q20 19 24 19 M42 22 Q40 19 44 19" fill="none" stroke-width="1.6"/>
    `,
  },
  cetacean: {
    label: 'CC0 Cetacean / Baleen Whale Silhouette Vector',
    svg: `
      <path d="M10 34 Q18 24 36 27 Q45 29 50 32 L55 26 L53 33 L55 40 L50 35 Q40 39 24 39 Q13 39 10 34 Z" fill-opacity="0.46"/>
      <path d="M24 36 L20 45 L30 38 Z" fill-opacity="0.62"/>
      <circle cx="17" cy="32.5" r="1.4" fill="#0f172a" fill-opacity="0.45"/>
    `,
  },
  mammal: {
    label: 'CC0 Crown Mammalian / Carnivoran Silhouette Vector',
    svg: `
      <path d="M15 28 L18 22 L22 26 Q32 25 43 29 Q49 31 52 39 L48 39 Q45 34 42 35 L42 46 L38 46 L38 37 L25 37 L24 46 L20 46 L20 35 L14 33 Z" fill-opacity="0.45"/>
      <path d="M16 33 L16 38" stroke-width="2" stroke="#ffffff"/>
    `,
  },
  proboscidean: {
    label: 'CC0 Proboscidean / Mammoth Curved-Tusk Silhouette Vector',
    svg: `
      <path d="M22 22 Q30 16 39 22 Q47 25 48 36 L48 46 L43 46 L43 38 L32 38 L32 46 L27 46 L27 35 L22 35 L20 44 Q16 44 17 37 Q17 26 22 22 Z" fill-opacity="0.45"/>
      <path d="M20 34 Q11 36 13 27" fill="none" stroke="#ffffff" stroke-width="2.2"/>
    `,
  },
  primate: {
    label: 'CC0 Hominin / Primate Cranial & Bipedal Silhouette Vector',
    svg: `
      <circle cx="32" cy="19" r="6.5" fill-opacity="0.5"/>
      <path d="M24 29 Q32 26 40 29 L43 41 L38 41 L36 33 L35 49 L30 49 L32 39 L29 49 L25 49 L27 33 L24 41 L20 41 Z" fill-opacity="0.42"/>
    `,
  },
  theropod: {
    label: 'CC0 Bipedal Theropod Dinosaur Silhouette Vector',
    svg: `
      <path d="M13 22 L24 20 L25 25 L17 26 L24 28 Q32 28 40 33 L54 29 L42 37 L35 38 L37 48 L32 48 L31 39 L27 45 L24 45 L27 36 L22 33 L19 36 L18 32 Q13 28 13 22 Z" fill-opacity="0.48"/>
      <circle cx="17" cy="22.5" r="1.2" fill="#ffffff"/>
    `,
  },
  sauropod: {
    label: 'CC0 Long-Necked Sauropodomorph Dinosaur Silhouette Vector',
    svg: `
      <path d="M14 16 L19 16 Q21 26 26 31 Q35 28 43 33 L54 39 L43 38 L42 48 L38 48 L38 39 L29 39 L28 48 L24 48 L24 36 Q19 29 16 19 L13 19 Z" fill-opacity="0.45"/>
    `,
  },
  ornithischian: {
    label: 'CC0 Ornithischian / Marginocephalian Frill & Horn Vector',
    svg: `
      <path d="M20 26 L26 18 L28 27 Q37 26 45 31 L52 37 L45 37 L44 46 L40 46 L40 38 L29 38 L28 46 L24 46 L24 36 L14 35 L18 31 L12 27 L19 29 Z" fill-opacity="0.45"/>
    `,
  },
  avian: {
    label: 'CC0 Avialan / Feathered Pennaraptoran Wing Silhouette Vector',
    svg: `
      <path d="M15 29 L21 26 Q29 17 44 19 Q38 26 35 31 L49 35 L36 36 L32 45 L28 45 L30 36 Q22 35 18 31 L13 31 Z" fill-opacity="0.48"/>
      <circle cx="18" cy="28" r="1.2" fill="#ffffff"/>
    `,
  },
  reptile: {
    label: 'CC0 Sauropsid / Archosaurian Diapsid Silhouette Vector',
    svg: `
      <path d="M12 33 L22 29 Q34 27 45 31 L55 34 L44 35 L41 43 L37 43 L38 36 L26 36 L23 43 L19 43 L22 35 L12 35 Z" fill-opacity="0.42"/>
    `,
  },
};

export function inferArchetypeForClade(
  node: Pick<CladeNode, 'id' | 'scientificName' | 'commonName' | 'rank' | 'parentId'>,
  ancestorIds: string[] = [],
): ArchetypeKey {
  const hay = `${node.id} ${node.scientificName} ${node.commonName} ${ancestorIds.join(' ')}`.toLowerCase();

  if (hay.includes('megalodon') || hay.includes('otodus') || hay.includes('chondrichth')) {
    return 'shark';
  }
  if (hay.includes('mammuthus') || hay.includes('mammoth') || hay.includes('proboscidea')) {
    return 'proboscidean';
  }
  if (
    hay.includes('homo') ||
    hay.includes('homin') ||
    hay.includes('australopithecus') ||
    hay.includes('pan') ||
    hay.includes('gorilla') ||
    hay.includes('primates')
  ) {
    return 'primate';
  }
  if (
    hay.includes('aves') ||
    hay.includes('avialae') ||
    hay.includes('archaeopteryx') ||
    hay.includes('falco') ||
    hay.includes('passer') ||
    hay.includes('microraptor')
  ) {
    return 'avian';
  }
  if (
    hay.includes('sauropod') ||
    hay.includes('brachiosaur') ||
    hay.includes('diplodoc') ||
    hay.includes('apatosaur') ||
    hay.includes('plateosaur')
  ) {
    return 'sauropod';
  }
  if (
    hay.includes('ornithischia') ||
    hay.includes('triceratops') ||
    hay.includes('stegosaur') ||
    hay.includes('ankylosaur') ||
    hay.includes('edmontosaur') ||
    hay.includes('iguanodon') ||
    hay.includes('parasaurolophus')
  ) {
    return 'ornithischian';
  }
  if (
    hay.includes('theropod') ||
    hay.includes('tyrannosaur') ||
    hay.includes('tarbosaur') ||
    hay.includes('albertosaur') ||
    hay.includes('daspletosaur') ||
    hay.includes('gorgosaur') ||
    hay.includes('velociraptor') ||
    hay.includes('deinonychus') ||
    hay.includes('allosaur') ||
    hay.includes('spinosaur') ||
    hay.includes('herrerasaur') ||
    hay.includes('coelophysis') ||
    hay.includes('dinosauria')
  ) {
    return 'theropod';
  }
  if (hay.includes('ginkgo')) {
    return 'plant';
  }
  if (
    hay.includes('sequoia') ||
    hay.includes('pinophyta') ||
    hay.includes('conifer') ||
    hay.includes('gymnosperm') ||
    hay.includes('pinus')
  ) {
    return 'conifer';
  }
  if (
    hay.includes('amanita') ||
    hay.includes('fungi') ||
    hay.includes('basidiomycota') ||
    hay.includes('ascomycota') ||
    hay.includes('mycota') ||
    hay.includes('mushroom')
  ) {
    return 'fungus';
  }
  if (
    hay.includes('ginkgo') ||
    hay.includes('arabidopsis') ||
    hay.includes('angiosperm') ||
    hay.includes('archaeplastida') ||
    hay.includes('viridiplantae') ||
    hay.includes('embryophyta') ||
    hay.includes('tracheophyta') ||
    hay.includes('spermatophyta') ||
    hay.includes('magnoliophyta') ||
    hay.includes('plant')
  ) {
    return 'plant';
  }
  if (
    hay.includes('balaenoptera') ||
    hay.includes('cetacea') ||
    hay.includes('whale') ||
    hay.includes('delphin')
  ) {
    return 'cetacean';
  }
  if (
    hay.includes('bradypus') ||
    hay.includes('choloepus') ||
    hay.includes('xenarthra') ||
    hay.includes('pilosa') ||
    hay.includes('folivora') ||
    hay.includes('megather') ||
    hay.includes('megalonyx') ||
    hay.includes('mylodon') ||
    hay.includes('thalassocnus') ||
    hay.includes('nothrotheriops') ||
    hay.includes('eremotherium') ||
    hay.includes('cingulata') ||
    hay.includes('vermilingua')
  ) {
    return 'xenarthran';
  }
  if (
    hay.includes('mammalia') ||
    hay.includes('theria') ||
    hay.includes('eutheria') ||
    hay.includes('morganucodon') ||
    hay.includes('smilodon') ||
    hay.includes('canis') ||
    hay.includes('felis') ||
    hay.includes('boreoeutheria')
  ) {
    return 'mammal';
  }
  if (
    hay.includes('synapsida') ||
    hay.includes('therapsida') ||
    hay.includes('cynodont') ||
    hay.includes('dimetrodon') ||
    hay.includes('gorgonops') ||
    hay.includes('lystrosaurus') ||
    hay.includes('thrinaxodon')
  ) {
    return 'synapsid';
  }
  if (
    hay.includes('sauropsida') ||
    hay.includes('diapsida') ||
    hay.includes('archosaur') ||
    hay.includes('lepidosaur') ||
    hay.includes('sphenodon') ||
    hay.includes('alligator') ||
    hay.includes('crocodyl') ||
    hay.includes('pterosaur') ||
    hay.includes('ichthyosaur') ||
    hay.includes('plesiosaur') ||
    hay.includes('mosasaur') ||
    hay.includes('hylonomus')
  ) {
    return 'reptile';
  }
  if (
    hay.includes('tetrapoda') ||
    hay.includes('tiktaalik') ||
    hay.includes('acanthostega') ||
    hay.includes('ichthyostega') ||
    hay.includes('temnospondyl') ||
    hay.includes('eryops') ||
    hay.includes('amniota')
  ) {
    return 'tetrapod';
  }
  if (
    hay.includes('vertebrata') ||
    hay.includes('chordata') ||
    hay.includes('gnathostom') ||
    hay.includes('osteichthyes') ||
    hay.includes('sarcopterygii') ||
    hay.includes('actinopterygii') ||
    hay.includes('latimeria') ||
    hay.includes('coelacanth') ||
    hay.includes('dunkleosteus') ||
    hay.includes('pikaia') ||
    hay.includes('haikouichthys')
  ) {
    return 'fish';
  }
  if (
    hay.includes('apis') ||
    hay.includes('insecta') ||
    hay.includes('hexapoda') ||
    hay.includes('hymenoptera') ||
    hay.includes('coleoptera') ||
    hay.includes('diptera') ||
    hay.includes('lepidoptera')
  ) {
    return 'insect';
  }
  if (
    hay.includes('arthropoda') ||
    hay.includes('trilobit') ||
    hay.includes('paradoxides') ||
    hay.includes('anomalocaris') ||
    hay.includes('opabinia') ||
    hay.includes('hallucigenia') ||
    hay.includes('bilateria') ||
    hay.includes('protostomia') ||
    hay.includes('ecdysozoa')
  ) {
    return 'trilobite';
  }
  return 'microbe';
}

export function getOfflineFallbackThumbnail(
  node: Pick<CladeNode, 'id' | 'scientificName' | 'commonName' | 'rank' | 'parentId' | 'stratigraphy'>,
  ancestorIds: string[] = [],
): TaxonMediaThumbnail {
  if ('thumbnail' in node && node.thumbnail) {
    return node.thumbnail as TaxonMediaThumbnail;
  }
  const archetype = inferArchetypeForClade(node, ancestorIds);
  const spec = ARCHETYPE_SVGS[archetype];
  const color = node.stratigraphy?.icsColorHex || '#38bdf8';
  return {
    imageUrl: toSvgDataUri(spec.svg, color),
    source: 'CuratedSilhouette',
    license: 'CC0 1.0 Public Domain',
    attribution: `${spec.label} (${node.scientificName})`,
    isSilhouette: true,
  };
}
