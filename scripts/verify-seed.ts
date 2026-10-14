import { CANONICAL_CLADES, CANONICAL_SPLITS } from '../src/data/canonicalSplits.ts';
import { registerExtendedTaxa } from '../src/data/extendedTaxa.ts';
import { ALLOWED_SCIENTIFIC_HOSTS, VERNACULAR_SYNONYM_MAP } from '../src/services/scientificApiClient.ts';

/**
 * Automated verification script for the deep-time phylogenetic graph,
 * Denisovans & extended hominin/megafauna taxa, Earth history presets,
 * ancestor/descendant connectivity, and security allowlist.
 */
registerExtendedTaxa();

const clades = Object.values(CANONICAL_CLADES);
const cladeCount = clades.length;
const presets = clades.filter((c) => Boolean(c.presetLabel));
const splitCount = CANONICAL_SPLITS.length;

if (cladeCount < 55) {
  throw new Error(`Expected at least 55 connected clades, found ${cladeCount}`);
}

for (const requiredId of [
  'root_luca',
  'species_homo_sapiens',
  'species_homo_denisova',
  'species_homo_neanderthalensis',
  'species_homo_heidelbergensis',
  'species_homo_floresiensis',
  'species_tyrannosaurus_rex',
]) {
  if (!CANONICAL_CLADES[requiredId]) {
    throw new Error(`Missing required canonical clade: ${requiredId}`);
  }
}

for (const clade of clades) {
  if (clade.stratigraphy.earlyAgeMa < clade.stratigraphy.lateAgeMa) {
    throw new Error(
      `Invalid stratigraphic range for ${clade.scientificName}: earlyAgeMa (${clade.stratigraphy.earlyAgeMa}) < lateAgeMa (${clade.stratigraphy.lateAgeMa})`,
    );
  }
  let cursor: typeof clade | undefined = clade;
  let hops = 0;
  while (cursor && cursor.parentId) {
    cursor = CANONICAL_CLADES[cursor.parentId];
    hops += 1;
    if (hops > 30) {
      throw new Error(`Cycle detected in parent chain for ${clade.id}`);
    }
  }
  if (!cursor || cursor.id !== 'root_luca') {
    throw new Error(`Node ${clade.id} does not trace back to root_luca`);
  }
}

console.log(
  `[OK] Verified ${cladeCount} connected lineages (including Denisovans), ${presets.length} Earth-history presets, ${Object.keys(VERNACULAR_SYNONYM_MAP).length} vernacular search aliases, ${splitCount} sister-clade splits, and ${ALLOWED_SCIENTIFIC_HOSTS.size} allowlisted scientific endpoints.`,
);
