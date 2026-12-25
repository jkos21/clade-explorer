import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CANONICAL_CLADES, CANONICAL_SPLITS, SEED_PALEO_LOCALITIES } from '../src/data/canonicalSplits.ts';
import {
  EVOLUTIONARY_JOURNEYS,
  EVOLUTIONARY_LEAPS,
  WHOS_CLOSER_CHALLENGES,
  getJourneyById,
  getLeapForClade,
} from '../src/data/discoveryContent.ts';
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
import type { TaxonNode } from '../src/domain/contracts.ts';

function computeMrcaFromPaths(a: TaxonNode, b: TaxonNode): { mrcaId: string; sharedLength: number } {
  const pathA = a.ancestorPathIds;
  const pathB = b.ancestorPathIds;
  const bIndex = new Map<string, number>();
  pathB.forEach((id, idx) => bIndex.set(id, idx));
  for (let i = pathA.length - 1; i >= 0; i -= 1) {
    const id = pathA[i];
    if (bIndex.has(id)) {
      return { mrcaId: id, sharedLength: i + 1 };
    }
  }
  return { mrcaId: 'luca', sharedLength: 1 };
}

describe('WS-1 Seed Datasets Integrity', () => {
  test('mobile seed counts and domain/extinction breakdown match v8.0.2', () => {
    assert.equal(CORE_ANIMAL_TAXA.length, 71);
    assert.equal(SLOTH_XENARTHRA_TAXA.length, 25);
    assert.equal(PLANT_MICROBE_TAXA.length, 31);
    assert.equal(MOBILE_SEED_TAXA.length, 127);

    const uniqueIds = new Set(MOBILE_SEED_TAXA.map((t) => t.id));
    assert.equal(uniqueIds.size, 127);

    const extantCount = MOBILE_SEED_TAXA.filter((t) => !t.isExtinct).length;
    const extinctCount = MOBILE_SEED_TAXA.filter((t) => t.isExtinct).length;
    assert.equal(extantCount, 101);
    assert.equal(extinctCount, 26);

    const byDomain = new Map<string, number>();
    for (const taxon of MOBILE_SEED_TAXA) {
      byDomain.set(taxon.domain, (byDomain.get(taxon.domain) ?? 0) + 1);
    }
    assert.equal(byDomain.get('ROOT'), 5);
    assert.equal(byDomain.get('ANIMAL'), 102);
    assert.equal(byDomain.get('PLANT'), 11);
    assert.equal(byDomain.get('FUNGI'), 4);
    assert.equal(byDomain.get('BACTERIA'), 3);
    assert.equal(byDomain.get('ARCHAEA'), 2);
    assert.equal(byDomain.get('PROTIST') ?? 0, 0);
  });

  test('SEED_TAXA combines mobile seeds and web additions with bidirectional links', () => {
    assert.equal(SEED_TAXA.length, MOBILE_SEED_TAXA.length + WEB_FOSSIL_ADDITIONS.length);
    assert.equal(Object.keys(SEED_TAXA_BY_ID).length, SEED_TAXA.length);

    for (const node of SEED_TAXA) {
      assert.equal(SEED_TAXA_BY_ID[node.id], node);
      if (node.parentId !== null) {
        const parent = SEED_TAXA_BY_ID[node.parentId];
        assert.ok(parent, `${node.id}.parentId "${node.parentId}" must exist`);
        assert.ok(
          parent.childrenIds.includes(node.id),
          `${parent.id}.childrenIds must include "${node.id}"`,
        );
      }
      for (const childId of node.childrenIds) {
        const child = SEED_TAXA_BY_ID[childId];
        assert.ok(child, `${node.id}.childrenIds entry "${childId}" must exist`);
        assert.equal(child.parentId, node.id, `${childId}.parentId must be "${node.id}"`);
      }
    }
  });

  test('every seed node traces cleanly to luca without cycles and preserves mobile ancestor chains', () => {
    for (const node of SEED_TAXA) {
      assert.equal(node.ancestorPathIds[0], 'luca', `${node.id} ancestorPathIds must start at luca`);
      assert.equal(
        node.ancestorPathIds[node.ancestorPathIds.length - 1],
        node.id,
        `${node.id} ancestorPathIds must end with itself`,
      );
      for (const ancId of node.ancestorPathIds) {
        assert.ok(SEED_TAXA_BY_ID[ancId], `${node.id} ancestor "${ancId}" must exist`);
      }

      let cursor: TaxonNode | undefined = node;
      let hops = 0;
      while (cursor?.parentId) {
        cursor = SEED_TAXA_BY_ID[cursor.parentId];
        hops += 1;
        assert.ok(hops <= 40, `cycle detected at ${node.id}`);
      }
      assert.equal(cursor?.id, 'luca', `${node.id} parent chain must terminate at luca`);
    }

    // No extra sloth taxa in WEB_FOSSIL_ADDITIONS
    const slothAdditions = WEB_FOSSIL_ADDITIONS.filter(
      (t) =>
        t.ancestorPathIds.includes('xenarthra') ||
        t.ancestorPathIds.includes('folivora') ||
        t.commonName?.toLowerCase().includes('sloth'),
    );
    assert.equal(slothAdditions.length, 0);

    // All web additions have valid stratigraphy
    for (const addition of WEB_FOSSIL_ADDITIONS) {
      assert.ok(addition.stratigraphy, `${addition.id} must have stratigraphy`);
      assert.ok(addition.stratigraphy.earlyAgeMa >= addition.stratigraphy.lateAgeMa);
      assert.ok(addition.stratigraphy.lateAgeMa >= 0);
    }
  });

  test('all pre-seeded taxon images have TaxonMediaAttribution, allowed source, and zero Unsplash URLs', () => {
    let remoteWikimediaCount = 0;
    let bundledCount = 0;
    for (const node of SEED_TAXA) {
      if (node.imageUrl) {
        assert.equal(
          node.imageUrl.toLowerCase().includes('images.unsplash.com'),
          false,
          `${node.id} must not use images.unsplash.com`,
        );
        const isRemoteWiki =
          node.imageUrl.startsWith('https://upload.wikimedia.org/') ||
          node.imageUrl.startsWith('https://thumb.wikimedia.org/');
        const isBundled = /^\/images\/taxa\/[a-z0-9._-]+\.webp$/i.test(node.imageUrl);
        assert.ok(
          isRemoteWiki || isBundled,
          `${node.id} imageUrl must be upload.wikimedia.org, thumb.wikimedia.org, or bundled /images/taxa/*.webp`,
        );
        assert.ok(node.media, `${node.id} must define media: TaxonMediaAttribution`);
        assert.equal(node.media.imageUrl, node.imageUrl);
        assert.ok(
          node.media.source === 'WikimediaCommons' ||
            node.media.source === 'EditorialReconstruction',
          `${node.id} media.source must be WikimediaCommons or EditorialReconstruction`,
        );
        assert.ok(node.media.license.length > 0);
        assert.ok(node.media.attribution.length > 0);
        if (isBundled) {
          bundledCount += 1;
        } else {
          remoteWikimediaCount += 1;
        }
      }
    }
    assert.equal(bundledCount, 30);
    assert.equal(remoteWikimediaCount, 16);
  });

  test('FEATURED_TAXON_IDS contains the exact 17 mobile featured IDs', () => {
    assert.equal(FEATURED_TAXON_IDS.length, 17);
    for (const id of FEATURED_TAXON_IDS) {
      assert.ok(SEED_TAXA_BY_ID[id], `featured ID "${id}" must exist in SEED_TAXA_BY_ID`);
    }
  });

  test('LEGACY_ID_ALIASES covers 100% of CANONICAL_CLADES, CANONICAL_SPLITS, and SEED_PALEO_LOCALITIES', () => {
    for (const cladeId of Object.keys(CANONICAL_CLADES)) {
      const mapped = LEGACY_ID_ALIASES[cladeId];
      assert.ok(mapped, `LEGACY_ID_ALIASES missing CANONICAL_CLADES key "${cladeId}"`);
      assert.ok(SEED_TAXA_BY_ID[mapped], `Alias "${cladeId}" -> "${mapped}" missing from SEED_TAXA`);
      assert.equal(resolveLegacyTaxonId(cladeId), mapped);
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
        assert.ok(SEED_TAXA_BY_ID[resolved], `Locality "${loc.occurrenceId}" clade "${loc.cladeId}" missing`);
      }
    }
  });
});

describe('WS-1 Discovery Content Integrity', () => {
  test('6 journeys with 42 stops all resolve cleanly', () => {
    assert.equal(EVOLUTIONARY_JOURNEYS.length, 6);
    const totalStops = EVOLUTIONARY_JOURNEYS.reduce((sum, j) => sum + j.stops.length, 0);
    assert.equal(totalStops, 42);

    for (const journey of EVOLUTIONARY_JOURNEYS) {
      assert.equal(getJourneyById(journey.id), journey);
      assert.ok(SEED_TAXA_BY_ID[journey.heroTaxonId], `missing hero ${journey.heroTaxonId}`);
      assert.ok(journey.stops.length > 0);
      for (const stop of journey.stops) {
        assert.ok(
          SEED_TAXA_BY_ID[stop.taxonId],
          `journey ${journey.id} stop ${stop.taxonId} missing from SEED_TAXA_BY_ID`,
        );
      }
    }
    assert.equal(getJourneyById('nonexistent-journey'), null);
  });

  test('14 evolutionary leaps all resolve and lookup helper works', () => {
    assert.equal(EVOLUTIONARY_LEAPS.length, 14);
    for (const leap of EVOLUTIONARY_LEAPS) {
      assert.ok(SEED_TAXA_BY_ID[leap.cladeId], `leap ${leap.id} cladeId ${leap.cladeId} missing`);
      assert.equal(getLeapForClade(leap.cladeId), leap);
    }
    assert.equal(getLeapForClade('nonexistent-clade'), null);
  });

  test('12 Whos Closer challenges are phylogenetically valid', () => {
    assert.equal(WHOS_CLOSER_CHALLENGES.length, 12);
    for (const challenge of WHOS_CLOSER_CHALLENGES) {
      const anchor = SEED_TAXA_BY_ID[challenge.anchorTaxonId];
      const candA = SEED_TAXA_BY_ID[challenge.candidateAId];
      const candB = SEED_TAXA_BY_ID[challenge.candidateBId];
      assert.ok(anchor, `challenge ${challenge.id} anchor missing`);
      assert.ok(candA, `challenge ${challenge.id} candidateA missing`);
      assert.ok(candB, `challenge ${challenge.id} candidateB missing`);
      assert.ok(
        challenge.closerCandidateId === challenge.candidateAId ||
          challenge.closerCandidateId === challenge.candidateBId,
      );
      const closer = SEED_TAXA_BY_ID[challenge.closerCandidateId]!;
      const farther =
        challenge.closerCandidateId === challenge.candidateAId ? candB : candA;

      const mrcaCloser = computeMrcaFromPaths(anchor, closer);
      const mrcaFarther = computeMrcaFromPaths(anchor, farther);

      assert.equal(
        mrcaCloser.mrcaId,
        challenge.mrcaWithCloserId,
        `${challenge.id} closer MRCA mismatch`,
      );
      assert.equal(
        mrcaFarther.mrcaId,
        challenge.mrcaWithFartherId,
        `${challenge.id} farther MRCA mismatch`,
      );
      assert.ok(
        mrcaCloser.sharedLength > mrcaFarther.sharedLength,
        `${challenge.id} closer shared path (${mrcaCloser.sharedLength}) must exceed farther (${mrcaFarther.sharedLength})`,
      );
    }
  });
});
