import type { TaxonNode } from '../../domain/contracts.ts';
import { CORE_ANIMAL_TAXA } from './coreAnimalTaxa.ts';
import { LEGACY_ID_ALIASES, resolveLegacyTaxonId } from './legacyIdAliases.ts';
import { PLANT_MICROBE_TAXA } from './plantMicrobeTaxa.ts';
import { SLOTH_XENARTHRA_TAXA } from './slothXenarthraTaxa.ts';
import { WEB_FOSSIL_ADDITIONS } from './webFossilAdditions.ts';

export {
  CORE_ANIMAL_TAXA,
  LEGACY_ID_ALIASES,
  PLANT_MICROBE_TAXA,
  SLOTH_XENARTHRA_TAXA,
  WEB_FOSSIL_ADDITIONS,
  resolveLegacyTaxonId,
};

/** Exact 127 mobile v8.0.2 seed taxa (71 core animal/root + 25 Xenarthra/sloth + 31 plant/microbe). */
export const MOBILE_SEED_TAXA: readonly TaxonNode[] = [
  ...CORE_ANIMAL_TAXA,
  ...SLOTH_XENARTHRA_TAXA,
  ...PLANT_MICROBE_TAXA,
];

function buildMergedSeedTaxa(
  mobileTaxa: readonly TaxonNode[],
  webAdditions: readonly TaxonNode[],
): readonly TaxonNode[] {
  const combined = [...mobileTaxa, ...webAdditions];
  const extraChildrenByParent = new Map<string, string[]>();

  for (const addition of webAdditions) {
    if (addition.parentId) {
      const existing = extraChildrenByParent.get(addition.parentId);
      if (existing) {
        if (!existing.includes(addition.id)) {
          existing.push(addition.id);
        }
      } else {
        extraChildrenByParent.set(addition.parentId, [addition.id]);
      }
    }
  }

  return combined.map((node) => {
    const additionsForParent = extraChildrenByParent.get(node.id);
    if (!additionsForParent || additionsForParent.length === 0) {
      return node;
    }
    const mergedChildren = [...node.childrenIds];
    for (const childId of additionsForParent) {
      if (!mergedChildren.includes(childId)) {
        mergedChildren.push(childId);
      }
    }
    return {
      ...node,
      childrenIds: mergedChildren,
    };
  });
}

/** Combined 127 mobile seed taxa + grafted web fossil & split-anchor additions with bidirectional childrenIds. */
export const SEED_TAXA: readonly TaxonNode[] = buildMergedSeedTaxa(
  MOBILE_SEED_TAXA,
  WEB_FOSSIL_ADDITIONS,
);

export const SEED_TAXA_BY_ID: Readonly<Record<string, TaxonNode>> = Object.fromEntries(
  SEED_TAXA.map((taxon) => [taxon.id, taxon]),
);

/** Exact 17 curated featured taxon IDs from mobile TaxonomyDatabase.kt. */
export const FEATURED_TAXON_IDS: readonly string[] = [
  'homo-sapiens',
  'bradypus-variegatus',
  'tyrannosaurus-rex',
  'ginkgo-biloba',
  'otodus-megalodon',
  'trilobita',
  'mammuthus-primigenius',
  'apis-mellifera',
  'escherichia-coli',
  'raphus-cucullatus',
  'sequoiadendron-giganteum',
  'tiktaalik-roseae',
  'amanita-muscaria',
  'archaeopteryx-lithographica',
  'balaenoptera-musculus',
  'lokiarchaeota',
  'luca',
];
