import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CANONICAL_CLADES, CANONICAL_SPLITS, SEED_PALEO_LOCALITIES } from '../src/data/canonicalSplits.ts';
import { registerExtendedTaxa } from '../src/data/extendedTaxa.ts';
import { getOfflineFallbackThumbnail } from '../src/data/taxonSilhouettes.ts';
import {
  ALLOWED_SCIENTIFIC_HOSTS,
  VERNACULAR_SYNONYM_MAP,
} from '../src/services/scientificApiClient.ts';
import {
  cleanTaxonQueryName,
  getImmediateTaxonThumbnail,
} from '../src/services/thumbnailService.ts';

/**
 * Integrity checks for the offline-first curated backbone (`canonicalSplits.ts`
 * + `extendedTaxa.ts`). Each invariant is its own test so a failure names the
 * exact rule and clade that broke.
 */
registerExtendedTaxa();

const clades = Object.values(CANONICAL_CLADES);

describe('canonical clade graph', () => {
  test('has at least 55 connected clades', () => {
    assert.ok(clades.length >= 55, `found ${clades.length}`);
  });

  test('contains required landmark taxa', () => {
    for (const requiredId of [
      'root_luca',
      'species_homo_sapiens',
      'species_homo_denisova',
      'species_homo_neanderthalensis',
      'species_homo_heidelbergensis',
      'species_homo_floresiensis',
      'species_tyrannosaurus_rex',
    ]) {
      assert.ok(CANONICAL_CLADES[requiredId], `missing ${requiredId}`);
    }
  });

  test('every id key matches node.id', () => {
    for (const [key, node] of Object.entries(CANONICAL_CLADES)) {
      assert.equal(node.id, key);
    }
  });

  test('stratigraphic ranges are ordered (earlyAgeMa ≥ lateAgeMa ≥ 0)', () => {
    for (const c of clades) {
      const { earlyAgeMa, lateAgeMa } = c.stratigraphy;
      assert.ok(earlyAgeMa >= lateAgeMa, `${c.id}: ${earlyAgeMa} < ${lateAgeMa}`);
      assert.ok(lateAgeMa >= 0, `${c.id}: negative lateAgeMa`);
    }
  });

  test('every node traces back to root_luca without cycles', () => {
    for (const clade of clades) {
      let cursor: typeof clade | undefined = clade;
      let hops = 0;
      while (cursor?.parentId) {
        cursor = CANONICAL_CLADES[cursor.parentId];
        hops += 1;
        assert.ok(hops <= 30, `cycle in parent chain for ${clade.id}`);
      }
      assert.equal(cursor?.id, 'root_luca', `${clade.id} does not reach root_luca`);
    }
  });

  test('parentId / childIds / sisterCladeIds reference existing nodes', () => {
    for (const c of clades) {
      if (c.parentId) assert.ok(CANONICAL_CLADES[c.parentId], `${c.id}.parentId → ${c.parentId}`);
      for (const id of c.childIds) assert.ok(CANONICAL_CLADES[id], `${c.id}.childIds → ${id}`);
      for (const id of c.sisterCladeIds) assert.ok(CANONICAL_CLADES[id], `${c.id}.sisterCladeIds → ${id}`);
    }
  });

  test('parent ↔ child links are bidirectional', () => {
    for (const c of clades) {
      if (c.parentId) {
        assert.ok(CANONICAL_CLADES[c.parentId]!.childIds.includes(c.id), `${c.parentId}.childIds lacks ${c.id}`);
      }
      for (const childId of c.childIds) {
        assert.equal(CANONICAL_CLADES[childId]?.parentId, c.id, `${childId}.parentId should be ${c.id}`);
      }
    }
  });
});

describe('sister-clade splits', () => {
  test('reference existing parent and branch clades', () => {
    assert.ok(CANONICAL_SPLITS.length > 0);
    for (const s of CANONICAL_SPLITS) {
      for (const id of [s.parentCladeId, s.leftBranch.cladeId, s.rightBranch.cladeId]) {
        assert.ok(CANONICAL_CLADES[id], `${s.id} → ${id}`);
      }
    }
  });
});

describe('seed paleo localities', () => {
  test('have valid coordinates and known clade ids', () => {
    for (const loc of SEED_PALEO_LOCALITIES) {
      assert.ok(Math.abs(loc.paleoLat) <= 90 && Math.abs(loc.paleoLng) <= 180, `${loc.occurrenceId} paleo coords`);
      assert.ok(Math.abs(loc.modernLat) <= 90 && Math.abs(loc.modernLng) <= 180, `${loc.occurrenceId} modern coords`);
      if (loc.cladeId) assert.ok(CANONICAL_CLADES[loc.cladeId], `${loc.occurrenceId} → ${loc.cladeId}`);
    }
  });
});

describe('offline thumbnails & search aliases', () => {
  test('every clade has an immediate thumbnail and an offline SVG fallback', () => {
    for (const c of clades) {
      const thumb = getImmediateTaxonThumbnail(c);
      assert.ok(
        thumb.imageUrl.startsWith('data:image/svg+xml;') || thumb.imageUrl.startsWith('https://'),
        `${c.id}: ${thumb.imageUrl.slice(0, 60)}`,
      );
      assert.ok(getOfflineFallbackThumbnail(c).imageUrl.startsWith('data:image/svg+xml;'), c.id);
    }
  });

  test('cleanTaxonQueryName never returns empty', () => {
    for (const c of clades) assert.ok(cleanTaxonQueryName(c.scientificName, c.id), c.id);
  });

  test('vernacular aliases are lowercase keys', () => {
    for (const key of Object.keys(VERNACULAR_SYNONYM_MAP)) assert.equal(key, key.toLowerCase());
  });
});

describe('security allowlist', () => {
  test('matches the AGENTS.md allowlist exactly', () => {
    assert.deepEqual([...ALLOWED_SCIENTIFIC_HOSTS].sort(), [
      'api.gbif.org',
      'api.opentreeoflife.org',
      'api.phylopic.org',
      'en.wikipedia.org',
      'gws.gplates.org',
      'images.phylopic.org',
      'macrostrat.org',
      'paleobiodb.org',
      'upload.wikimedia.org',
    ]);
  });
});
