import { existsSync, readFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CANONICAL_CLADES, CANONICAL_SPLITS, SEED_PALEO_LOCALITIES } from '../src/data/canonicalSplits.ts';
import {
  CORE_ANIMAL_TAXA,
  FEATURED_TAXON_IDS,
  LEGACY_ID_ALIASES,
  MOBILE_SEED_TAXA,
  PLANT_MICROBE_TAXA,
  SEED_TAXA,
  SEED_TAXA_BY_ID,
  SLOTH_XENARTHRA_TAXA,
  WEB_FOSSIL_ADDITIONS,
  resolveLegacyTaxonId,
} from '../src/data/seedTaxa/index.ts';
import { getOfflineFallbackThumbnail, inferArchetypeForClade } from '../src/data/taxonSilhouettes.ts';
import type { TaxonNode } from '../src/domain/contracts.ts';
import { isPlaceholderImageUrl } from '../src/domain/extinctionInference.ts';
import { createTaxonomyDatabase } from '../src/domain/taxonomyDatabase.ts';
import {
  ALLOWED_SCIENTIFIC_API_HOSTS,
  ALLOWED_SCIENTIFIC_HOSTS,
  ALLOWED_SCIENTIFIC_MEDIA_HOSTS,
  VERNACULAR_SYNONYM_MAP,
} from '../src/services/scientificApiClient.ts';
import {
  cleanTaxonQueryName,
  getImmediateTaxonMedia,
  getImmediateTaxonThumbnail,
  isBundledLocalTaxonImageUrl,
} from '../src/services/thumbnailService.ts';

/**
 * Integrity checks for BOTH the primary mobile-ported `SEED_TAXA` graph
 * (`src/data/seedTaxa/`) and the retained deep-time `CANONICAL_CLADES` graph
 * (`src/data/canonicalSplits.ts`), plus 14-host allowlist & CSP parity.
 */

const clades = Object.values(CANONICAL_CLADES);

describe('SEED_TAXA backbone integrity', () => {
  test('combines 127 mobile seed taxa and WEB_FOSSIL_ADDITIONS with unique IDs', () => {
    assert.equal(CORE_ANIMAL_TAXA.length, 71);
    assert.equal(SLOTH_XENARTHRA_TAXA.length, 25);
    assert.equal(PLANT_MICROBE_TAXA.length, 31);
    assert.equal(MOBILE_SEED_TAXA.length, 127);
    assert.equal(SEED_TAXA.length, MOBILE_SEED_TAXA.length + WEB_FOSSIL_ADDITIONS.length);
    assert.equal(Object.keys(SEED_TAXA_BY_ID).length, SEED_TAXA.length);

    const uniqueIds = new Set(SEED_TAXA.map((t) => t.id));
    assert.equal(uniqueIds.size, SEED_TAXA.length);
    assert.equal(FEATURED_TAXON_IDS.length, 17);
    for (const id of FEATURED_TAXON_IDS) {
      assert.ok(SEED_TAXA_BY_ID[id], `missing featured taxon "${id}"`);
    }
  });

  test('parentId ↔ childrenIds are bidirectional and every node reaches luca without cycles', () => {
    for (const node of SEED_TAXA) {
      assert.equal(SEED_TAXA_BY_ID[node.id], node);
      if (node.parentId !== null) {
        const parent = SEED_TAXA_BY_ID[node.parentId];
        assert.ok(parent, `${node.id}.parentId → ${node.parentId}`);
        assert.ok(parent.childrenIds.includes(node.id), `${parent.id}.childrenIds lacks ${node.id}`);
      } else {
        assert.equal(node.id, 'luca');
      }

      for (const childId of node.childrenIds) {
        const child = SEED_TAXA_BY_ID[childId];
        assert.ok(child, `${node.id}.childrenIds → ${childId}`);
        assert.equal(child.parentId, node.id, `${childId}.parentId should be ${node.id}`);
      }

      let cursor: TaxonNode | undefined = node;
      let hops = 0;
      while (cursor?.parentId) {
        cursor = SEED_TAXA_BY_ID[cursor.parentId];
        hops += 1;
        assert.ok(hops <= 40, `cycle in parent chain for ${node.id}`);
      }
      assert.equal(cursor?.id, 'luca', `${node.id} does not reach luca`);
      assert.equal(node.ancestorPathIds[0], 'luca', `${node.id}.ancestorPathIds must start at luca`);
      assert.equal(node.ancestorPathIds[node.ancestorPathIds.length - 1], node.id);
    }
  });

  test('zero SEED_TAXA contain images.unsplash.com and offline media/SVG fallbacks resolve cleanly', () => {
    for (const node of SEED_TAXA) {
      assert.equal(
        node.imageUrl?.toLowerCase().includes('images.unsplash.com') ?? false,
        false,
        `${node.id} must not use images.unsplash.com`,
      );
      assert.equal(
        node.imageUrl?.includes('/800px-') ?? false,
        false,
        `${node.id} must not use deprecated /800px- Wikimedia thumb width`,
      );
      if (node.imageUrl) {
        assert.equal(isPlaceholderImageUrl(node.imageUrl), false, `${node.id} placeholder imageUrl`);
        if (isBundledLocalTaxonImageUrl(node.imageUrl)) {
          const diskPath = new URL(`../public${node.imageUrl}`, import.meta.url);
          assert.ok(existsSync(diskPath), `${node.id} bundled asset missing: ${node.imageUrl}`);
          assert.ok(statSync(diskPath).size > 0, `${node.id} bundled asset is empty: ${node.imageUrl}`);
        }
      }

      const media = getImmediateTaxonMedia(node);
      assert.ok(
        media.imageUrl.startsWith('data:image/svg+xml;') ||
          media.imageUrl.startsWith('https://upload.wikimedia.org/') ||
          media.imageUrl.startsWith('https://thumb.wikimedia.org/') ||
          isBundledLocalTaxonImageUrl(media.imageUrl),
        `${node.id} immediate media: ${media.imageUrl.slice(0, 60)}`,
      );
      assert.ok(media.license.length > 0, `${node.id} media.license must be non-empty`);
      assert.ok(media.attribution.length > 0, `${node.id} media.attribution must be non-empty`);

      const thumb = getImmediateTaxonThumbnail(node);
      assert.ok(
        thumb.imageUrl.startsWith('data:image/svg+xml;') ||
          thumb.imageUrl.startsWith('https://') ||
          isBundledLocalTaxonImageUrl(thumb.imageUrl),
        `${node.id} immediate thumb: ${thumb.imageUrl.slice(0, 60)}`,
      );
    }

    for (const id of FEATURED_TAXON_IDS) {
      const node = SEED_TAXA_BY_ID[id]!;
      assert.equal(
        node.imageUrl,
        `/images/taxa/${id}.webp`,
        `Featured taxon ${id} must reference bundled /images/taxa/${id}.webp`,
      );
      assert.ok(node.media?.license && node.media.license.length > 0, `${id} missing media.license`);
      assert.ok(node.media?.attribution && node.media.attribution.length > 0, `${id} missing media.attribution`);
    }

    const expectedArchetypes: Array<[string, string]> = [
      ['ginkgo-biloba', 'plant'],
      ['sequoiadendron-giganteum', 'conifer'],
      ['amanita-muscaria', 'fungus'],
      ['apis-mellifera', 'insect'],
      ['balaenoptera-musculus', 'cetacean'],
      ['bradypus-variegatus', 'xenarthran'],
    ];
    for (const [taxonId, expected] of expectedArchetypes) {
      const node = SEED_TAXA_BY_ID[taxonId]!;
      const actual = inferArchetypeForClade(
        {
          id: node.id,
          scientificName: node.scientificName,
          commonName: node.commonName ?? '',
          rank: 'species',
          parentId: node.parentId,
        },
        [...node.ancestorPathIds],
      );
      assert.equal(actual, expected, `Archetype mismatch for ${taxonId}`);
    }
  });

  test('LEGACY_ID_ALIASES resolves 100% of CANONICAL_CLADES, CANONICAL_SPLITS, and SEED_PALEO_LOCALITIES into SEED_TAXA', () => {
    for (const cladeId of Object.keys(CANONICAL_CLADES)) {
      const mapped = LEGACY_ID_ALIASES[cladeId];
      assert.ok(mapped, `LEGACY_ID_ALIASES missing CANONICAL_CLADES key "${cladeId}"`);
      assert.ok(SEED_TAXA_BY_ID[mapped], `Alias "${cladeId}" -> "${mapped}" missing from SEED_TAXA_BY_ID`);
      assert.equal(resolveLegacyTaxonId(cladeId), mapped);
    }

    for (const legacyExtendedId of [
      'species_homo_denisova',
      'species_homo_floresiensis',
      'species_homo_heidelbergensis',
      'species_homo_habilis',
      'species_tyrannosaurus_mcraeensis',
      'species_dimetrodon_grandis',
      'species_sphenodon_punctatus',
      'species_edmontosaurus_annectens',
      'species_falco_peregrinus',
      'genus_paradoxides',
      'genus_tarbosaurus',
      'genus_albertosaurus',
      'species_allosaurus',
    ]) {
      const resolved = resolveLegacyTaxonId(legacyExtendedId);
      assert.ok(SEED_TAXA_BY_ID[resolved], `Legacy ID "${legacyExtendedId}" -> "${resolved}" missing`);
    }

    for (const split of CANONICAL_SPLITS) {
      for (const id of [split.parentCladeId, split.leftBranch.cladeId, split.rightBranch.cladeId]) {
        const resolved = resolveLegacyTaxonId(id);
        assert.ok(SEED_TAXA_BY_ID[resolved], `Split "${split.id}" clade "${id}" -> "${resolved}" missing`);
      }
    }

    for (const loc of SEED_PALEO_LOCALITIES) {
      if (loc.cladeId) {
        const resolved = resolveLegacyTaxonId(loc.cladeId);
        assert.ok(SEED_TAXA_BY_ID[resolved], `Locality "${loc.occurrenceId}" clade "${loc.cladeId}" -> "${resolved}" missing`);
      }
    }
  });
});

describe('canonical clade graph', () => {
  test('has at least 55 connected clades', () => {
    assert.ok(clades.length >= 55, `found ${clades.length}`);
  });

  test('contains required landmark taxa', () => {
    for (const requiredId of [
      'root_luca',
      'species_homo_sapiens',
      'species_homo_neanderthalensis',
      'species_tyrannosaurus_rex',
      'species_tyrannosaurus_mcraeensis',
      'species_dimetrodon_grandis',
    ]) {
      assert.ok(CANONICAL_CLADES[requiredId], `missing ${requiredId}`);
    }
    for (const webId of ['homo-denisova', 'homo-floresiensis', 'homo-heidelbergensis']) {
      assert.ok(SEED_TAXA_BY_ID[webId], `missing web fossil addition ${webId}`);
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
    for (const t of SEED_TAXA) assert.ok(cleanTaxonQueryName(t.scientificName, t.id), t.id);
  });

  test('vernacular aliases are lowercase keys', () => {
    for (const key of Object.keys(VERNACULAR_SYNONYM_MAP)) assert.equal(key, key.toLowerCase());
  });
});

describe('security allowlist & index.html CSP', () => {
  test('ALLOWED_SCIENTIFIC_HOSTS matches the exact 14-host allowlist (9 API + 5 media CDN)', () => {
    assert.equal(ALLOWED_SCIENTIFIC_API_HOSTS.size, 9);
    assert.equal(ALLOWED_SCIENTIFIC_MEDIA_HOSTS.size, 5);
    assert.equal(ALLOWED_SCIENTIFIC_HOSTS.size, 14);

    assert.deepEqual([...ALLOWED_SCIENTIFIC_HOSTS].sort(), [
      'api.gbif.org',
      'api.inaturalist.org',
      'api.opentreeoflife.org',
      'api.phylopic.org',
      'commons.wikimedia.org',
      'en.wikipedia.org',
      'gws.gplates.org',
      'images.phylopic.org',
      'inaturalist-open-data.s3.amazonaws.com',
      'macrostrat.org',
      'paleobiodb.org',
      'static.inaturalist.org',
      'thumb.wikimedia.org',
      'upload.wikimedia.org',
    ]);
  });

  test('index.html CSP meta enforces all 14 hosts and zero * wildcards', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const cspMatch = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
    assert.ok(cspMatch, 'index.html must define a Content-Security-Policy meta tag');
    const csp = cspMatch[1]!;

    assert.equal(csp.includes('*'), false, 'CSP must not contain * wildcards');
    assert.ok(csp.includes("manifest-src 'self'"), 'CSP must include manifest-src self');
    assert.ok(csp.includes("worker-src 'self' blob:"), 'CSP must include worker-src self blob:');

    const imgSrcMatch = csp.match(/img-src\s+([^;]+)/);
    const connectSrcMatch = csp.match(/connect-src\s+([^;]+)/);
    assert.ok(imgSrcMatch, 'CSP must include img-src');
    assert.ok(connectSrcMatch, 'CSP must include connect-src');

    for (const mediaHost of ALLOWED_SCIENTIFIC_MEDIA_HOSTS) {
      assert.ok(
        imgSrcMatch[1]!.includes(`https://${mediaHost}`),
        `CSP img-src missing https://${mediaHost}`,
      );
    }
    for (const host of ALLOWED_SCIENTIFIC_HOSTS) {
      assert.ok(
        connectSrcMatch[1]!.includes(`https://${host}`),
        `CSP connect-src missing https://${host}`,
      );
    }
  });

  test('SEED_TAXA uses zero thumb.wikimedia.org URLs and hydrateAbsorbedCache preserves bundled assets & canonicalizes Wikimedia hosts', () => {
    for (const node of SEED_TAXA) {
      if (node.imageUrl) {
        assert.equal(
          node.imageUrl.startsWith('https://thumb.wikimedia.org/'),
          false,
          `${node.id} must not pre-seed thumb.wikimedia.org imageUrl`,
        );
      }
      if (node.media?.imageUrl) {
        assert.equal(
          node.media.imageUrl.startsWith('https://thumb.wikimedia.org/'),
          false,
          `${node.id} must not pre-seed thumb.wikimedia.org media.imageUrl`,
        );
      }
    }

    const db = createTaxonomyDatabase(SEED_TAXA);
    const homoSeed = db.getTaxonById('homo-sapiens');
    const neanderthalSeed = db.getTaxonById('homo-neanderthalensis');
    assert.ok(homoSeed && neanderthalSeed);

    const staleHomo: TaxonNode = {
      ...homoSeed,
      imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/Old.jpg/800px-Old.jpg?utm_source=en.wikipedia.org',
      media: {
        imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/Old.jpg/800px-Old.jpg?utm_source=en.wikipedia.org',
        source: 'WikimediaCommons',
        license: 'CC BY-SA 4.0',
        attribution: 'Stale Cache',
      },
    };
    const staleNeanderthal: TaxonNode = {
      ...neanderthalSeed,
      imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e6/Brno.jpg/800px-Brno.jpg?utm_source=en.wikipedia.org',
      media: {
        imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e6/Brno.jpg/800px-Brno.jpg?utm_source=en.wikipedia.org',
        source: 'WikimediaCommons',
        license: 'CC0 1.0 Public Domain',
        attribution: 'Stale Neanderthal',
      },
    };
    const nullSeedEntry: TaxonNode = {
      ...homoSeed,
      id: 'bradypus-variegatus',
      imageUrl: null,
      media: undefined,
    };

    db.hydrateAbsorbedCache({
      version: 1,
      taxa: [staleHomo, staleNeanderthal, nullSeedEntry],
      queries: {},
      dynamicChildren: {},
    });

    const hydratedHomo = db.getTaxonById('homo-sapiens');
    const hydratedSloth = db.getTaxonById('bradypus-variegatus');
    const hydratedNeanderthal = db.getTaxonById('homo-neanderthalensis');

    assert.equal(hydratedHomo?.imageUrl, homoSeed.imageUrl);
    assert.equal(hydratedHomo?.media?.imageUrl, homoSeed.media?.imageUrl);
    assert.equal(hydratedSloth?.imageUrl, '/images/taxa/bradypus-variegatus.webp');
    assert.equal(
      hydratedNeanderthal?.imageUrl,
      'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e6/Brno.jpg/500px-Brno.jpg',
    );
    assert.equal(
      hydratedNeanderthal?.media?.imageUrl,
      'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e6/Brno.jpg/500px-Brno.jpg',
    );
  });
});
