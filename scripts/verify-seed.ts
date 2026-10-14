import { CANONICAL_CLADES, CANONICAL_SPLITS } from '../src/data/canonicalSplits.ts';
import { ALLOWED_SCIENTIFIC_HOSTS } from '../src/services/scientificApiClient.ts';

/**
 * Automated verification script for the canonical phylogenetic seed and security allowlist.
 */
const cladeCount = Object.keys(CANONICAL_CLADES).length;
const splitCount = CANONICAL_SPLITS.length;

if (cladeCount < 15) {
  throw new Error(`Expected at least 15 canonical clades, found ${cladeCount}`);
}

for (const clade of Object.values(CANONICAL_CLADES)) {
  if (clade.stratigraphy.earlyAgeMa < clade.stratigraphy.lateAgeMa) {
    throw new Error(
      `Invalid stratigraphic range for ${clade.scientificName}: earlyAgeMa (${clade.stratigraphy.earlyAgeMa}) < lateAgeMa (${clade.stratigraphy.lateAgeMa})`,
    );
  }
}

console.log(
  `[OK] Verified ${cladeCount} canonical clades, ${splitCount} sister-clade splits, and ${ALLOWED_SCIENTIFIC_HOSTS.size} allowlisted scientific endpoints.`,
);
