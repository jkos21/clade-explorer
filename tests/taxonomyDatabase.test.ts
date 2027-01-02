import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  EVOLUTIONARY_JOURNEYS,
  EVOLUTIONARY_LEAPS,
  WHOS_CLOSER_CHALLENGES,
} from '../src/data/discoveryContent.ts';
import { FEATURED_TAXON_IDS, SEED_TAXA } from '../src/data/seedTaxa/index.ts';
import type { TaxonNode } from '../src/domain/contracts.ts';
import {
  hasUnmistakableExtinctText,
  isInvalidOrNonCladisticTaxonName,
  isPlaceholderImageUrl,
  KNOWN_EXTINCT_CLADES_AND_GENERA,
  KNOWN_EXTINCT_SPECIES_NAMES,
} from '../src/domain/extinctionInference.ts';
import { buildTaxonDossier } from '../src/domain/taxonDossier.ts';
import {
  createTaxonomyDatabase,
  DOMAIN_META,
  getDomainMeta,
  getRankLabel,
  getRankLevel,
  getTaxonCardSnippet,
  getTaxonDisplayName,
  getTaxonExtinctionSummary,
  getTaxonShortName,
  isGenericTaxonomicDescription,
  isPlaceholderDescription,
  isPlaceholderSynapomorphy,
  MAX_ABSORBED_TAXA_CACHE,
  NON_ROOT_DOMAINS,
  sanitizeVernacularCommonName,
  TAXON_RANK_META,
  taxonomyDatabase,
} from '../src/domain/taxonomyDatabase.ts';

function makeTaxon(overrides: Partial<TaxonNode> & Pick<TaxonNode, 'id' | 'scientificName'>): TaxonNode {
  return {
    commonName: null,
    domain: 'ANIMAL',
    rank: 'species',
    isExtinct: false,
    extinctionTime: null,
    temporalRange: 'Extant (Living)',
    geologicalPeriod: 'Holocene (Present)',
    synapomorphy: 'Biological classification from online registry',
    description: 'Online taxon entry.',
    habitat: 'Global',
    dietOrMetabolism: 'Heterotroph',
    imageUrl: null,
    parentId: null,
    childrenIds: [],
    ancestorPathIds: [],
    fossilOrDiscoveryLocation: null,
    ...overrides,
  };
}

describe('WS-2 TaxonomyDatabase & Extinction Inference', () => {
  beforeEach(() => {
    taxonomyDatabase.clearDynamicCacheForTesting();
  });

  afterEach(() => {
    taxonomyDatabase.clearDynamicCacheForTesting();
  });

  it('lucaRootExists', () => {
    const luca = taxonomyDatabase.getTaxonById('luca');
    assert.ok(luca, 'LUCA should exist in taxonomy database');
    assert.equal(luca.scientificName, 'LUCA');
    assert.equal(luca.domain, 'ROOT');
    assert.equal(luca.isExtinct, true);
  });

  it('lineageToLuca_terminatesAtLuca', () => {
    const humanSteps = taxonomyDatabase.getAncestryToLuca('homo-sapiens');
    assert.ok(humanSteps.length > 0, 'Human lineage should have ancestry steps');
    assert.equal(humanSteps[0]?.taxon.id, 'luca', 'First step must be LUCA');
    assert.equal(
      humanSteps[humanSteps.length - 1]?.taxon.id,
      'homo-sapiens',
      'Last step must be Homo sapiens',
    );
    assert.equal(humanSteps[0]?.isRoot, true);
    assert.equal(humanSteps[humanSteps.length - 1]?.isTarget, true);

    const trexSteps = taxonomyDatabase.getAncestryToLuca('tyrannosaurus-rex');
    assert.ok(trexSteps.length > 0, 'T-Rex lineage should have ancestry steps');
    assert.equal(trexSteps[0]?.taxon.id, 'luca', 'First step must be LUCA');
    assert.equal(
      trexSteps[trexSteps.length - 1]?.taxon.id,
      'tyrannosaurus-rex',
      'Last step must be T-Rex',
    );

    const slothSteps = taxonomyDatabase.getAncestryToLuca('bradypus-variegatus');
    assert.ok(slothSteps.length > 0, 'Sloth lineage should have ancestry steps');
    assert.equal(slothSteps[0]?.taxon.id, 'luca', 'First step must be LUCA');
    assert.equal(
      slothSteps[slothSteps.length - 1]?.taxon.id,
      'bradypus-variegatus',
      'Last step must be Bradypus variegatus',
    );
    assert.ok(slothSteps.some((s) => s.taxon.id === 'xenarthra'));
    assert.ok(slothSteps.some((s) => s.taxon.id === 'folivora'));

    // Every seed node must trace cleanly to LUCA with zero cycles
    for (const seed of SEED_TAXA) {
      const steps = taxonomyDatabase.getAncestryToLuca(seed.id);
      assert.ok(steps.length > 0, `Seed '${seed.id}' must have ancestry steps`);
      assert.equal(steps[0]?.taxon.id, 'luca', `Seed '${seed.id}' must start at luca`);
      assert.equal(steps[0]?.isRoot, true);
      assert.equal(
        steps[steps.length - 1]?.taxon.id,
        seed.id,
        `Seed '${seed.id}' must end at itself`,
      );
      assert.equal(steps[steps.length - 1]?.isTarget, true);
      const uniqueIds = new Set(steps.map((s) => s.taxon.id));
      assert.equal(
        uniqueIds.size,
        steps.length,
        `Seed '${seed.id}' ancestry path must not contain cycles`,
      );
    }
  });

  it('searchSloth_findsAllExtantAndExtinctSlothsAndOrdersLivingFirst', () => {
    const top10Sloths = taxonomyDatabase.searchTypeahead('sloth', 10);
    assert.equal(top10Sloths.length, 10);
    assert.ok(
      top10Sloths.some((t) => t.id === 'folivora'),
      'Top results for sloth should include Folivora',
    );
    assert.ok(
      top10Sloths.some((t) => t.id === 'bradypus-variegatus'),
      'Top results for sloth should include Brown-throated sloth',
    );
    assert.ok(
      top10Sloths.some((t) => t.id === 'bradypus-tridactylus'),
      'Top results for sloth should include Pale-throated sloth',
    );
    assert.ok(
      top10Sloths.some((t) => t.id === 'choloepus-hoffmanni'),
      "Top results for sloth should include Hoffmann's two-toed sloth",
    );
    assert.ok(
      top10Sloths.some((t) => t.id === 'choloepus-didactylus'),
      "Top results for sloth should include Linnaeus's two-toed sloth",
    );
    assert.equal(top10Sloths[0]?.isExtinct, false, 'First sloth result should be extant');

    const allSloths = taxonomyDatabase.searchAllLocal('sloth');
    assert.ok(allSloths.length > 12, 'All sloth results should exceed 12');
    assert.ok(allSloths.some((t) => t.id === 'megatherium-americanum'));
    assert.ok(allSloths.some((t) => t.id === 'megalonyx-jeffersonii'));
    assert.ok(allSloths.some((t) => t.id === 'thalassocnus-natans'));
  });

  it('absorbTaxa_cachesOnlineResultsAndUpdatesReport', () => {
    const onlineDiscovered = makeTaxon({
      id: 'online-inat-999991',
      scientificName: 'Acratocnus odontrigonus',
      commonName: 'Puerto Rican Ground Sloth',
      domain: 'ANIMAL',
      rank: 'species',
      isExtinct: true,
      extinctionTime: 'Holocene',
      temporalRange: 'Pleistocene to Holocene',
      geologicalPeriod: 'Quaternary',
      synapomorphy: 'Insular Caribbean arboreal/semi-arboreal sloth',
      description: 'Extinct sloth native to Puerto Rico.',
      habitat: 'Puerto Rico montane forests',
    });

    const report = taxonomyDatabase.absorbTaxa([onlineDiscovered], 'sloth');
    assert.ok(report.newlyAbsorbedCount >= 1, 'Should report newly absorbed taxon');
    assert.equal(
      report.seedRebuildRecommended,
      true,
      'Should recommend seed rebuild when new taxa are absorbed',
    );
    assert.equal(taxonomyDatabase.isAbsorbedTaxon('online-inat-999991'), true);
    assert.equal(taxonomyDatabase.isNewlyDiscoveredInSession('online-inat-999991'), true);

    const allSlothsAfterAbsorb = taxonomyDatabase.searchAllLocal('sloth');
    assert.ok(
      allSlothsAfterAbsorb.some((t) => t.scientificName === 'Acratocnus odontrigonus'),
      'Absorbed online taxon should immediately appear in local cache search',
    );
  });

  it('searchTypeahead_matchesCommonAndScientificNames', () => {
    assert.ok(taxonomyDatabase.searchTypeahead('human').some((t) => t.id === 'homo-sapiens'));
    assert.ok(
      taxonomyDatabase.searchTypeahead('Tyrannosaurus').some((t) => t.id === 'tyrannosaurus-rex'),
    );
    assert.ok(taxonomyDatabase.searchTypeahead('Ginkgo').some((t) => t.id === 'ginkgo-biloba'));
    assert.ok(taxonomyDatabase.searchTypeahead('coli').some((t) => t.id === 'escherichia-coli'));
  });

  it('extinctionStatus_isAccurate', () => {
    const dodo = taxonomyDatabase.getTaxonById('raphus-cucullatus');
    assert.ok(dodo);
    assert.equal(dodo.isExtinct, true);
    assert.ok(dodo.extinctionTime);

    const human = taxonomyDatabase.getTaxonById('homo-sapiens');
    assert.ok(human);
    assert.equal(human.isExtinct, false);

    const trilobite = taxonomyDatabase.getTaxonById('trilobita');
    assert.ok(trilobite);
    assert.equal(trilobite.isExtinct, true);
  });

  it('descendantTree_hasChildren', () => {
    assert.ok(taxonomyDatabase.getChildren('mammalia').length > 0);
    assert.ok(taxonomyDatabase.getChildren('dinosauria').length > 0);
  });

  it('allSeedChildrenIdsResolveAndMajorLineagesHaveSiblings', () => {
    for (const node of SEED_TAXA) {
      for (const childId of node.childrenIds) {
        assert.ok(
          taxonomyDatabase.getTaxonById(childId),
          `Child ID '${childId}' referenced by '${node.id}' must exist in TaxonomyDatabase`,
        );
      }
    }

    assert.ok(taxonomyDatabase.getSisterTaxa('homo').some((t) => t.id === 'pan'));
    assert.ok(taxonomyDatabase.getSisterTaxa('hominini').some((t) => t.id === 'gorillini'));
    assert.ok(taxonomyDatabase.getSisterTaxa('homininae').some((t) => t.id === 'ponginae'));
    assert.ok(taxonomyDatabase.getSisterTaxa('hominidae').some((t) => t.id === 'hylobatidae'));
    assert.ok(
      taxonomyDatabase.getSisterTaxa('sarcopterygii').some((t) => t.id === 'actinopterygii'),
    );
    assert.ok(taxonomyDatabase.getSisterTaxa('amniota').some((t) => t.id === 'amphibia'));
    assert.ok(taxonomyDatabase.getSisterTaxa('folivora').some((t) => t.id === 'vermilingua'));
    assert.ok(taxonomyDatabase.getSisterTaxa('pilosa').some((t) => t.id === 'cingulata'));
  });

  it('dynamicGenusFamilyAndSpecies_cachesSiblingsAndDescendantsInRepository', () => {
    const baseAncestorPath = [
      'luca',
      'cellular-organisms',
      'eukaryota',
      'amorphea',
      'opisthokonta',
      'holozoa',
      'metazoa',
      'bilateria',
      'deuterostomia',
      'chordata',
      'vertebrata',
      'gnathostomata',
      'osteichthyes',
      'sarcopterygii',
      'tetrapodomorpha',
      'tetrapoda',
      'amniota',
      'synapsida',
      'therapsida',
      'cynodontia',
      'mammalia',
      'theria',
      'eutheria',
      'placentalia',
      'boreoeutheria',
    ];

    const felidae = makeTaxon({
      id: 'online-inat-41964',
      scientificName: 'Felidae',
      commonName: 'Cats',
      rank: 'family',
      geologicalPeriod: 'Oligocene to Present',
      synapomorphy: 'Retractile claws, hypercarnivorous carnassial dentition',
      description: 'Biological family of cats.',
      parentId: 'boreoeutheria',
      childrenIds: ['online-inat-41967', 'online-inat-41975'],
      ancestorPathIds: [...baseAncestorPath, 'online-inat-41964'],
    });

    const panthera = makeTaxon({
      id: 'online-inat-41967',
      scientificName: 'Panthera',
      commonName: 'Roaring Cats',
      rank: 'genus',
      geologicalPeriod: 'Pliocene to Present',
      synapomorphy: 'Incomplete ossification of hyoid bone enabling roaring',
      description: 'Genus of big cats including lions, tigers, jaguars, and leopards.',
      habitat: 'Africa, Asia, Americas',
      parentId: 'online-inat-41964',
      childrenIds: ['online-inat-41970', 'online-inat-41968'],
      ancestorPathIds: [...felidae.ancestorPathIds, 'online-inat-41967'],
    });

    const felis = makeTaxon({
      id: 'online-inat-41975',
      scientificName: 'Felis',
      commonName: 'Small Cats',
      rank: 'genus',
      geologicalPeriod: 'Pliocene to Present',
      synapomorphy: 'Purring vocalization, high-frequency prey detection',
      description: 'Genus of small cats.',
      parentId: 'online-inat-41964',
      ancestorPathIds: [...felidae.ancestorPathIds, 'online-inat-41975'],
    });

    const lion = makeTaxon({
      id: 'online-inat-41970',
      scientificName: 'Panthera leo',
      commonName: 'Lion',
      rank: 'species',
      geologicalPeriod: 'Pleistocene to Present',
      synapomorphy: 'Social pride structure, sexually dimorphic mane',
      description: 'Large social felid native to Africa and India.',
      habitat: 'Savannas and grasslands',
      parentId: 'online-inat-41967',
      ancestorPathIds: [...panthera.ancestorPathIds, 'online-inat-41970'],
    });

    const tiger = makeTaxon({
      id: 'online-inat-41968',
      scientificName: 'Panthera tigris',
      commonName: 'Tiger',
      rank: 'species',
      geologicalPeriod: 'Pleistocene to Present',
      synapomorphy: 'Vertical dark stripes on reddish-orange fur, apex solitary predator',
      description: 'Largest living cat species.',
      habitat: 'Asian forests and mangroves',
      parentId: 'online-inat-41967',
      ancestorPathIds: [...panthera.ancestorPathIds, 'online-inat-41968'],
    });

    taxonomyDatabase.absorbTaxa([felidae, panthera, felis, lion, tiger]);

    const pantheraSiblings = taxonomyDatabase.getSisterTaxa('online-inat-41967');
    assert.ok(
      pantheraSiblings.some((t) => t.scientificName === 'Felis'),
      'Panthera should have cached sibling genus Felis',
    );

    const pantheraDescendants = taxonomyDatabase.getChildren('online-inat-41967');
    assert.ok(
      pantheraDescendants.some((t) => t.scientificName === 'Panthera leo'),
      'Panthera should have cached descendant Panthera leo',
    );
    assert.ok(
      pantheraDescendants.some((t) => t.scientificName === 'Panthera tigris'),
      'Panthera should have cached descendant Panthera tigris',
    );

    const lionSiblings = taxonomyDatabase.getSisterTaxa('online-inat-41970');
    assert.ok(
      lionSiblings.some((t) => t.scientificName === 'Panthera tigris'),
      'Lion should have cached sibling Tiger',
    );
    assert.equal(taxonomyDatabase.getParentTaxon('online-inat-41970')?.id, 'online-inat-41967');
  });

  it('computeMrcaComparison_findsExactSharedAncestorAndDivergingPaths', () => {
    const humanVsPan = taxonomyDatabase.computeMrcaComparison('homo-sapiens', 'pan');
    assert.ok(humanVsPan);
    assert.equal(humanVsPan.mrca.id, 'hominini');
    assert.equal(humanVsPan.sharedPathFromLuca[0]?.id, 'luca');
    assert.equal(
      humanVsPan.sharedPathFromLuca[humanVsPan.sharedPathFromLuca.length - 1]?.id,
      'hominini',
    );
    assert.ok(humanVsPan.branchToA.some((t) => t.id === 'homo-sapiens'));
    assert.ok(humanVsPan.branchToB.some((t) => t.id === 'pan'));

    const humanVsSloth = taxonomyDatabase.computeMrcaComparison(
      'homo-sapiens',
      'bradypus-variegatus',
    );
    assert.ok(humanVsSloth);
    assert.equal(humanVsSloth.mrca.id, 'placentalia');
    assert.equal(humanVsSloth.branchToA[0]?.id, 'boreoeutheria');
    assert.equal(humanVsSloth.branchToB[0]?.id, 'xenarthra');

    const humanVsTrex = taxonomyDatabase.computeMrcaComparison(
      'homo-sapiens',
      'tyrannosaurus-rex',
    );
    assert.ok(humanVsTrex);
    assert.equal(humanVsTrex.mrca.id, 'amniota');
    assert.equal(humanVsTrex.branchToA[0]?.id, 'synapsida');
    assert.equal(humanVsTrex.branchToB[0]?.id, 'sauropsida');
  });

  it('seedTaxa_doNotContainGenericUnsplashPlaceholderImages', () => {
    const allTaxa = taxonomyDatabase.getAllTaxa();
    const withUnsplash = allTaxa.filter(
      (t) => t.imageUrl?.toLowerCase().includes('images.unsplash.com') === true,
    );
    assert.equal(
      withUnsplash.length,
      0,
      `Seed taxa should not contain Unsplash URLs: ${withUnsplash.map((t) => t.id).join(', ')}`,
    );

    assert.equal(isPlaceholderImageUrl(null), true);
    assert.equal(isPlaceholderImageUrl(''), true);
    assert.equal(isPlaceholderImageUrl('   '), true);
    assert.equal(
      isPlaceholderImageUrl('https://images.unsplash.com/photo-123456'),
      true,
    );
    assert.equal(
      isPlaceholderImageUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Test.jpg'),
      false,
    );
  });

  it('discoveryContent_journeysAndLeapsAndWhosCloserAreValidAndPhylogeneticallySound', () => {
    assert.ok(EVOLUTIONARY_JOURNEYS.length >= 6, 'Should have at least 6 curated journeys');
    for (const journey of EVOLUTIONARY_JOURNEYS) {
      assert.ok(
        taxonomyDatabase.getTaxonById(journey.heroTaxonId),
        `Journey '${journey.id}' heroTaxonId '${journey.heroTaxonId}' must exist`,
      );
      assert.ok(journey.stops.length > 0, `Journey '${journey.id}' must have stops`);
      for (const stop of journey.stops) {
        assert.ok(
          taxonomyDatabase.getTaxonById(stop.taxonId),
          `Journey '${journey.id}' stop '${stop.taxonId}' must exist`,
        );
      }
    }

    assert.ok(EVOLUTIONARY_LEAPS.length >= 14, 'Should have at least 14 evolutionary leaps');
    for (const leap of EVOLUTIONARY_LEAPS) {
      assert.ok(
        taxonomyDatabase.getTaxonById(leap.cladeId),
        `Leap '${leap.id}' cladeId '${leap.cladeId}' must exist`,
      );
    }

    assert.ok(
      WHOS_CLOSER_CHALLENGES.length >= 10,
      "Should have at least 10 Who's Closer challenges",
    );
    for (const challenge of WHOS_CLOSER_CHALLENGES) {
      assert.ok(taxonomyDatabase.getTaxonById(challenge.anchorTaxonId));
      assert.ok(taxonomyDatabase.getTaxonById(challenge.candidateAId));
      assert.ok(taxonomyDatabase.getTaxonById(challenge.candidateBId));

      const fartherId =
        challenge.closerCandidateId === challenge.candidateAId
          ? challenge.candidateBId
          : challenge.candidateAId;

      const mrcaCloser = taxonomyDatabase.computeMrcaComparison(
        challenge.anchorTaxonId,
        challenge.closerCandidateId,
      );
      const mrcaFarther = taxonomyDatabase.computeMrcaComparison(
        challenge.anchorTaxonId,
        fartherId,
      );

      assert.ok(mrcaCloser);
      assert.ok(mrcaFarther);
      assert.equal(
        mrcaCloser.mrca.id,
        challenge.mrcaWithCloserId,
        `Challenge '${challenge.id}' closer MRCA must match`,
      );
      assert.equal(
        mrcaFarther.mrca.id,
        challenge.mrcaWithFartherId,
        `Challenge '${challenge.id}' farther MRCA must match`,
      );
      assert.ok(
        mrcaCloser.sharedPathFromLuca.length > mrcaFarther.sharedPathFromLuca.length,
        `Challenge '${challenge.id}' closer candidate must share deeper lineage than farther candidate`,
      );
    }
  });

  it('archaeopteryxAndExtinctLineages_markGenusFamilyAndChildrenAsExtinct', () => {
    const gbifArchaeopterygidae = makeTaxon({
      id: 'online-7190001',
      scientificName: 'Archaeopterygidae',
      rank: 'family',
      isExtinct: false,
      temporalRange: 'Extant (Living)',
      geologicalPeriod: 'Holocene (Present)',
      synapomorphy: 'Biological classification from GBIF',
      description: 'Online record from GBIF.',
      parentId: 'theropoda',
      childrenIds: ['online-7190002'],
    });

    const gbifArchaeopteryxGenus = makeTaxon({
      id: 'online-7190002',
      scientificName: 'Archaeopteryx',
      commonName: 'Urvogel',
      rank: 'genus',
      isExtinct: false,
      temporalRange: 'Extant (Living)',
      geologicalPeriod: 'Holocene (Present)',
      synapomorphy: 'Biological classification from GBIF',
      description: 'Online record from GBIF.',
      parentId: 'online-7190001',
      childrenIds: ['archaeopteryx-lithographica', 'online-7190003', 'online-7190004'],
    });

    const gbifBavarica = makeTaxon({
      id: 'online-7190003',
      scientificName: 'Archaeopteryx bavarica',
      rank: 'species',
      isExtinct: false,
      temporalRange: 'Extant (Living)',
      geologicalPeriod: 'Holocene (Present)',
      synapomorphy: 'Descendant sub-clade of Archaeopteryx',
      description: 'Daughter lineage of Archaeopteryx.',
      habitat: 'Worldwide',
      parentId: 'online-7190002',
    });

    const gbifSiemensii = makeTaxon({
      id: 'online-7190004',
      scientificName: 'Archaeopteryx siemensii',
      rank: 'species',
      isExtinct: false,
      temporalRange: 'Extant (Living)',
      geologicalPeriod: 'Holocene (Present)',
      synapomorphy: 'Descendant sub-clade of Archaeopteryx',
      description: 'Daughter lineage of Archaeopteryx.',
      habitat: 'Worldwide',
      parentId: 'online-7190002',
    });

    taxonomyDatabase.absorbTaxa(
      [gbifArchaeopterygidae, gbifArchaeopteryxGenus, gbifBavarica, gbifSiemensii],
      'Archaeopteryx',
    );

    const resolvedFamily = taxonomyDatabase.getTaxonById('online-7190001');
    assert.ok(resolvedFamily);
    assert.equal(resolvedFamily.isExtinct, true, 'Archaeopterygidae must be marked extinct');
    assert.equal(
      resolvedFamily.temporalRange.toLowerCase().includes('extant'),
      false,
      'Archaeopterygidae temporalRange must not claim Extant',
    );

    const resolvedGenus = taxonomyDatabase.getTaxonById('online-7190002');
    assert.ok(resolvedGenus);
    assert.equal(resolvedGenus.isExtinct, true, 'Archaeopteryx genus must be marked extinct');
    assert.equal(resolvedGenus.extinctionTime, 'Late Jurassic (~150 Mya)');
    assert.equal(resolvedGenus.temporalRange, '150 – 148 Million Years Ago');
    assert.equal(resolvedGenus.geologicalPeriod, 'Late Jurassic (Tithonian)');

    const genusChildren = taxonomyDatabase.getChildren('online-7190002');
    assert.ok(genusChildren.length >= 3, 'Archaeopteryx genus should have children');
    assert.ok(
      genusChildren.every((c) => c.isExtinct),
      'Every child species of Archaeopteryx must be marked extinct',
    );

    const lithographicaSisters = taxonomyDatabase.getSisterTaxa('archaeopteryx-lithographica');
    assert.ok(
      lithographicaSisters.every((s) => s.isExtinct),
      'Every sister species of Archaeopteryx lithographica must be marked extinct',
    );

    // Downward inheritance under extinct clade Trilobita
    const unflaggedTrilobiteChild = makeTaxon({
      id: 'online-7190099',
      scientificName: 'Walliserops trifurcatus',
      commonName: 'Trident Trilobite',
      rank: 'species',
      isExtinct: false,
      temporalRange: 'Extant (Living)',
      geologicalPeriod: 'Holocene (Present)',
      synapomorphy: 'Trident rostrum',
      description: 'Devonian trilobite.',
      habitat: 'Marine',
      parentId: 'trilobita',
      ancestorPathIds: [
        'luca',
        'cellular-organisms',
        'eukaryota',
        'amorphea',
        'opisthokonta',
        'holozoa',
        'metazoa',
        'bilateria',
        'protostomia',
        'ecdysozoa',
        'arthropoda',
        'trilobita',
        'online-7190099',
      ],
    });

    taxonomyDatabase.absorbTaxa([unflaggedTrilobiteChild]);
    const resolvedTrilobiteChild = taxonomyDatabase.getTaxonById('online-7190099');
    assert.ok(resolvedTrilobiteChild);
    assert.equal(
      resolvedTrilobiteChild.isExtinct,
      true,
      'Child of extinct clade Trilobita must inherit isExtinct = true',
    );
    assert.equal(
      resolvedTrilobiteChild.temporalRange.toLowerCase().includes('extant'),
      false,
      'Child of extinct clade must not have Extant temporalRange',
    );

    // Extant seed clades must never be falsely marked extinct
    assert.equal(taxonomyDatabase.getTaxonById('aves')?.isExtinct, false);
    assert.equal(taxonomyDatabase.getTaxonById('theropoda')?.isExtinct, false);
    assert.equal(taxonomyDatabase.getTaxonById('dinosauria')?.isExtinct, false);
    assert.equal(taxonomyDatabase.getTaxonById('ginkgo-biloba')?.isExtinct, false);
  });

  it('exportAbsorbedCache and hydrateAbsorbedCache enforce LRU bound of 200', () => {
    const db = createTaxonomyDatabase(SEED_TAXA);
    assert.equal(db.getSeedTaxonCount(), SEED_TAXA.length);

    // Enrich a non-bundled seed taxon with a non-placeholder image
    const unbundledSeed = SEED_TAXA.find((t) => !t.imageUrl?.startsWith('/images/taxa/'));
    assert.ok(unbundledSeed, 'Expected at least one seed taxon without a bundled local image');
    const enrichedImageUrl = 'https://upload.wikimedia.org/wikipedia/commons/test/Enriched_seed.jpg';
    db.updateTaxonImage(unbundledSeed.id, enrichedImageUrl);

    // Insert 225 unseeded absorbed taxa
    const toEpithet = (n: number): string => {
      let x = n;
      let out = '';
      while (x > 0) {
        x -= 1;
        out = String.fromCharCode(97 + (x % 26)) + out;
        x = Math.floor(x / 26);
      }
      return `taxon${out}`;
    };
    const batch: TaxonNode[] = [];
    for (let i = 1; i <= 225; i++) {
      batch.push(
        makeTaxon({
          id: `online-lru-${i}`,
          scientificName: `Testus ${toEpithet(i)}`,
          commonName: `Test Taxon ${i}`,
          parentId: 'mammalia',
        }),
      );
    }
    db.absorbTaxa(batch, 'testus');

    assert.equal(
      db.getAbsorbedCount(),
      MAX_ABSORBED_TAXA_CACHE,
      `Absorbed unseeded cache must be LRU-bounded to ${MAX_ABSORBED_TAXA_CACHE}`,
    );
    // Oldest entries (1..25) evicted; newest (26..225) retained
    assert.equal(db.getTaxonById('online-lru-1'), null);
    assert.equal(db.getTaxonById('online-lru-25'), null);
    assert.ok(db.getTaxonById('online-lru-26'));
    assert.ok(db.getTaxonById('online-lru-225'));

    // Seed enrichment must never be evicted by the unseeded LRU cap
    assert.equal(db.getTaxonById(unbundledSeed.id)?.imageUrl, enrichedImageUrl);

    const exported = db.exportAbsorbedCache();
    assert.equal(exported.version, 1);
    const unseededExported = exported.taxa.filter(
      (t) => !SEED_TAXA.some((seed) => seed.id === t.id),
    );
    assert.equal(unseededExported.length, MAX_ABSORBED_TAXA_CACHE);

    // Hydrate into a fresh DB instance
    const restoredDb = createTaxonomyDatabase(SEED_TAXA);
    const loaded = restoredDb.hydrateAbsorbedCache(exported);
    assert.equal(loaded, exported.taxa.length);
    assert.equal(restoredDb.getAbsorbedCount(), MAX_ABSORBED_TAXA_CACHE);
    assert.ok(restoredDb.getTaxonById('online-lru-225'));
    assert.equal(restoredDb.getTaxonById(unbundledSeed.id)?.imageUrl, enrichedImageUrl);
  });

  it('metadata helpers, featured IDs, and extinction text guards behave accurately', () => {
    assert.equal(FEATURED_TAXON_IDS.length, 17);
    assert.equal(taxonomyDatabase.getFeaturedTaxa().length, 17);
    assert.equal(NON_ROOT_DOMAINS.length, 6);
    assert.equal(DOMAIN_META.PROTIST.themeColor, '#14B8A6');
    assert.equal(getDomainMeta('FUNGI').displayName, 'Fungus');
    assert.equal(getRankLabel('suborder'), 'Suborder');
    assert.equal(getRankLevel('root'), 0);
    assert.equal(getRankLevel('subspecies'), 14);
    assert.equal(Object.keys(TAXON_RANK_META).length, 26);

    const human = taxonomyDatabase.getTaxonById('homo-sapiens');
    assert.ok(human);
    assert.equal(getTaxonDisplayName(human), 'Homo sapiens (Modern Human)');
    assert.equal(getTaxonShortName(human), 'Modern Human');
    assert.equal(getTaxonExtinctionSummary(human), 'Extant (Living)');

    const dodo = taxonomyDatabase.getTaxonById('raphus-cucullatus');
    assert.ok(dodo);
    assert.ok(getTaxonExtinctionSummary(dodo).startsWith('Extinct • '));

    assert.ok(KNOWN_EXTINCT_CLADES_AND_GENERA.size >= 220);
    assert.equal(KNOWN_EXTINCT_SPECIES_NAMES.size, 31);

    // Living-fossil / extinct-relatives guards must prevent false positives
    assert.equal(
      hasUnmistakableExtinctText(
        'Coelacanth',
        'Often called a living fossil; it was thought to be extinct until 1938.',
      ),
      false,
    );
    assert.equal(
      hasUnmistakableExtinctText(
        'Not extinct species',
        'Has many extinct relatives from the Cretaceous.',
      ),
      false,
    );
    assert.equal(
      hasUnmistakableExtinctText(
        null,
        'Spinosaurus is an extinct genus of theropod dinosaur that lived in the Late Cretaceous.',
      ),
      true,
    );
  });

  it('multi-hop upward extinction propagation marks genus, subfamily, and family extinct top-down', () => {
    const db = createTaxonomyDatabase(SEED_TAXA);
    const family = makeTaxon({
      id: 'online-upward-family',
      scientificName: 'Hypotheticalidae',
      rank: 'family',
      isExtinct: false,
      parentId: 'dinosauria',
      childrenIds: ['online-upward-subfamily'],
    });
    const subfamily = makeTaxon({
      id: 'online-upward-subfamily',
      scientificName: 'Hypotheticalinae',
      rank: 'subfamily',
      isExtinct: false,
      parentId: 'online-upward-family',
      childrenIds: ['online-upward-genus'],
    });
    const genus = makeTaxon({
      id: 'online-upward-genus',
      scientificName: 'Hypotheticalus',
      rank: 'genus',
      isExtinct: false,
      parentId: 'online-upward-subfamily',
      childrenIds: ['online-upward-species'],
    });
    const extinctSpecies = makeTaxon({
      id: 'online-upward-species',
      scientificName: 'Hypotheticalus antiquus',
      rank: 'species',
      isExtinct: true,
      extinctionTime: 'Late Cretaceous (~70 Mya)',
      temporalRange: '75 – 70 Million Years Ago',
      geologicalPeriod: 'Late Cretaceous',
      parentId: 'online-upward-genus',
    });

    db.absorbTaxa([family, subfamily, genus, extinctSpecies]);

    assert.equal(db.getTaxonById('online-upward-genus')?.isExtinct, true);
    assert.equal(db.getTaxonById('online-upward-subfamily')?.isExtinct, true);
    assert.equal(db.getTaxonById('online-upward-family')?.isExtinct, true);
  });

  it('same-batch duplicate scientificName cross-parenting never creates self-parenting loop', () => {
    const db = createTaxonomyDatabase(SEED_TAXA);
    const a1 = makeTaxon({
      id: 'online-alias-1',
      scientificName: 'Aliastaxon',
      rank: 'genus',
      parentId: 'online-alias-2',
    });
    const a2 = makeTaxon({
      id: 'online-alias-2',
      scientificName: 'Aliastaxon',
      rank: 'genus',
      parentId: 'online-alias-1',
    });

    db.absorbTaxa([a1, a2]);

    const resolved1 = db.getTaxonById('online-alias-1');
    const resolved2 = db.getTaxonById('online-alias-2');
    assert.ok(resolved1);
    assert.ok(resolved2);
    assert.equal(resolved1.id, 'online-alias-1');
    assert.equal(resolved2.id, 'online-alias-1');
    assert.notEqual(resolved1.parentId, resolved1.id);
    assert.equal(resolved1.parentId, null);
    assert.equal(db.getParentTaxon('online-alias-1'), null);
    assert.equal(db.getParentTaxon('online-alias-2'), null);
  });

  it('living-fossil guard applies across commonName and description and keeps Latimeria extant', () => {
    assert.equal(
      hasUnmistakableExtinctText('Genus of fishes once thought to be extinct', 'Living fossil.'),
      false,
    );
    assert.equal(
      hasUnmistakableExtinctText('Order of fishes thought to be extinct', 'Living fossil.'),
      false,
    );
    assert.equal(
      hasUnmistakableExtinctText('Clade with extinct members', null),
      false,
    );

    const db = createTaxonomyDatabase(SEED_TAXA);
    const latimeria = makeTaxon({
      id: 'online-latimeria',
      scientificName: 'Latimeria',
      commonName: 'Genus of fishes once thought to be extinct',
      rank: 'genus',
      isExtinct: false,
      description: 'Living fossil lobe-finned fish rediscovered in 1938.',
      parentId: 'actinistia',
    });
    const normalized = db.normalizeTaxonExtinction(latimeria);
    assert.equal(normalized.isExtinct, false);
  });

  it('isInvalidOrNonCladisticTaxonName rejects invalid/hybrid/placeholder names and accepts all SEED_TAXA', () => {
    const invalidNames = [
      '',
      '   ',
      'Homo afer',
      'Homo sapiens afer',
      'Homo sapiens ferus',
      'Homo sapiens monstrosus',
      'Homo sapiens cognatus',
      'Homo stultae',
      'Ursus arctos × maritimus',
      'Felis catus x silvestris',
      'Tyrannosaurus spec',
      'Ursus sp.',
      'Canis cf. lupus',
      'Equus (Hemionus)',
      'Homo BOLD:AAA1234',
    ];
    for (const name of invalidNames) {
      assert.equal(
        isInvalidOrNonCladisticTaxonName(name),
        true,
        `Expected "${name}" to be rejected`,
      );
    }

    for (const seed of SEED_TAXA) {
      assert.equal(
        isInvalidOrNonCladisticTaxonName(seed.scientificName),
        false,
        `Expected seed taxon "${seed.scientificName}" (${seed.id}) to be accepted`,
      );
    }
  });

  it('hydrateAbsorbedCache strips non-seed subspecies from species nodes and skips invalid records', () => {
    const db = createTaxonomyDatabase(SEED_TAXA);
    const seedHomoSapiens = db.getTaxonById('homo-sapiens');
    assert.ok(seedHomoSapiens);

    db.hydrateAbsorbedCache({
      version: 1,
      taxa: [
        {
          ...seedHomoSapiens,
          childrenIds: ['online-10856082', 'online-8918155'],
        },
        makeTaxon({
          id: 'online-10856082',
          scientificName: 'Homo sapiens afer',
          rank: 'subspecies',
          parentId: 'homo-sapiens',
        }),
        makeTaxon({
          id: 'online-8918155',
          scientificName: 'Homo sapiens cognatus',
          rank: 'subspecies',
          parentId: 'homo-sapiens',
        }),
        makeTaxon({
          id: 'online-inat-9991',
          scientificName: 'Ursus arctos × maritimus',
          rank: 'species',
          parentId: 'ursus',
        }),
        makeTaxon({
          id: 'online-4974719',
          scientificName: 'Homo sapiens idaltu',
          rank: 'subspecies',
          isExtinct: true,
          parentId: 'homo-sapiens',
        }),
        makeTaxon({
          id: 'online-4827564',
          scientificName: 'Homo erectus',
          rank: 'species',
          isExtinct: true,
          parentId: 'homo',
        }),
      ],
      queries: {
        homo: ['homo-sapiens', 'online-10856082', 'online-4827564'],
      },
      dynamicChildren: {
        'homo-sapiens': ['online-10856082', 'online-4974719'],
        homo: ['online-4827564', 'online-10856082'],
      },
    });

    const hs = db.getTaxonById('homo-sapiens');
    assert.ok(hs);
    assert.deepEqual(hs.childrenIds, []);
    assert.deepEqual(db.getChildren('homo-sapiens'), []);
    assert.equal(db.getTaxonById('online-10856082'), null);
    assert.equal(db.getTaxonById('online-8918155'), null);
    assert.equal(db.getTaxonById('online-inat-9991'), null);
    assert.equal(db.getTaxonById('online-4974719'), null);

    const erectus = db.getTaxonById('online-4827564');
    assert.ok(erectus);
    assert.equal(erectus.isExtinct, true);
  });

  it('sanitizes generic taxonomic descriptions out of commonName without affecting curated seed names', () => {
    const genericExamples = [
      'Genus of pachycephalosaurid dinosaurs',
      'Extinct genus of dinosaurs',
      'A species of flowering plant',
      'Taxon (PBDB Live)',
      'Amtocephale (GBIF Resolved)',
    ];

    for (const sample of genericExamples) {
      assert.equal(
        isGenericTaxonomicDescription(sample),
        true,
        `Expected generic description match for "${sample}"`,
      );
      assert.equal(sanitizeVernacularCommonName(sample), null);
    }

    for (const seed of SEED_TAXA) {
      assert.equal(
        seed.commonName === null ? null : sanitizeVernacularCommonName(seed.commonName),
        seed.commonName,
        `Curated seed commonName for "${seed.id}" should not be sanitized: "${seed.commonName}"`,
      );
    }

    const db = createTaxonomyDatabase(SEED_TAXA);
    db.hydrateAbsorbedCache({
      version: 1,
      taxa: [
        makeTaxon({
          id: 'online-pachy',
          scientificName: 'Pachycephalosaurus',
          commonName: 'Genus of pachycephalosaurid dinosaurs',
          rank: 'genus',
          isExtinct: true,
        }),
        makeTaxon({
          id: 'online-amto',
          scientificName: 'Amtocephale',
          commonName: 'Extinct genus of dinosaurs',
          rank: 'genus',
          isExtinct: true,
        }),
      ],
      queries: {},
      dynamicChildren: {},
    });

    const pachy = db.getTaxonById('online-pachy');
    const amto = db.getTaxonById('online-amto');
    assert.ok(pachy);
    assert.ok(amto);
    assert.equal(pachy.commonName, null);
    assert.equal(amto.commonName, null);
    assert.equal(getTaxonShortName(pachy), 'Pachycephalosaurus');
    assert.equal(getTaxonShortName(amto), 'Amtocephale');
    assert.equal(getTaxonDisplayName(pachy), 'Pachycephalosaurus');

    db.absorbTaxa([
      makeTaxon({
        id: 'online-absorbed-generic',
        scientificName: 'Stygimoloch',
        commonName: 'Extinct genus of dinosaurs',
        rank: 'genus',
        isExtinct: true,
      }),
    ]);
    const styg = db.getTaxonById('online-absorbed-generic');
    assert.ok(styg);
    assert.equal(styg.commonName, null);
    assert.equal(getTaxonShortName(styg), 'Stygimoloch');
  });

  it('detects fossil placeholder text and formats informative card snippets', () => {
    assert.equal(
      isPlaceholderSynapomorphy('Fossil descendant sub-clade of Amniota'),
      true,
    );
    assert.equal(
      isPlaceholderDescription(
        'Extinct daughter lineage of Amniota, documented in the Paleobiology Database.',
      ),
      true,
    );

    const mesosaurus = makeTaxon({
      id: 'online-meso',
      scientificName: 'Mesosaurus',
      rank: 'genus',
      isExtinct: true,
      synapomorphy: 'Fossil descendant sub-clade of Amniota',
      description:
        'Mesosaurus (meaning "middle lizard") is an extinct genus of marine reptile from the late Early Permian.',
    });
    assert.equal(
      getTaxonCardSnippet(mesosaurus),
      'Extinct genus of marine reptile from the late Early Permian.',
    );

    const gnorhimo = makeTaxon({
      id: 'online-gnorhimo',
      scientificName: 'Gnorhimosuchus',
      rank: 'genus',
      isExtinct: true,
      geologicalPeriod: 'Prehistoric',
      temporalRange: '~277.3 – 274.4 Ma',
      synapomorphy: 'Fossil descendant sub-clade of Amniota',
      description:
        'Extinct daughter lineage of Amniota, documented in the Paleobiology Database.',
    });
    assert.equal(getTaxonCardSnippet(gnorhimo), 'Permian • ~277.3 – 274.4 Ma');

    const human = taxonomyDatabase.getTaxonById('homo-sapiens');
    assert.ok(human);
    assert.equal(getTaxonCardSnippet(human), human.synapomorphy.trim());

    // Re-absorbing with richer Wikipedia description and stratigraphy upgrades PBDB-only node
    const db = createTaxonomyDatabase(SEED_TAXA);
    db.absorbTaxa([
      makeTaxon({
        id: 'online-upgrade-1',
        scientificName: 'Kraterokheirodon',
        rank: 'genus',
        isExtinct: true,
        geologicalPeriod: 'Prehistoric',
        temporalRange: 'Fossil record',
        synapomorphy: 'Fossil descendant sub-clade of Amniota',
        description:
          'Fossil record from the Triassic (Carnian) (~237 – 227.3 Ma) • 1 PBDB occurrence.',
      }),
    ]);
    db.absorbTaxa([
      makeTaxon({
        id: 'online-upgrade-1',
        scientificName: 'Kraterokheirodon',
        rank: 'genus',
        isExtinct: true,
        geologicalPeriod: 'Triassic (Carnian)',
        temporalRange: '~237 – 227.3 Ma',
        synapomorphy: 'Fossil descendant sub-clade of Amniota',
        description:
          'Kraterokheirodon is an extinct genus of enigmatic tetrapod from the Late Triassic Chinle Formation of Arizona.',
      }),
    ]);
    const upgraded = db.getTaxonById('online-upgrade-1');
    assert.ok(upgraded);
    assert.equal(upgraded.geologicalPeriod, 'Triassic (Carnian)');
    assert.equal(upgraded.temporalRange, '~237 – 227.3 Ma');
    assert.ok(upgraded.description.includes('Chinle Formation'));
  });

  it('buildTaxonDossier aggregates stratigraphy, paleogeography, traits, IUCN status, and grounded links', () => {
    const therapsida = taxonomyDatabase.getTaxonById('therapsida');
    assert.ok(therapsida);
    const therapsidaDossier = buildTaxonDossier(therapsida);
    assert.ok(therapsidaDossier.leadSummary.length >= 120);
    assert.ok(therapsidaDossier.leadSummary.toLowerCase().includes('pangaea'));
    assert.ok(therapsidaDossier.deepTime);
    assert.equal(therapsidaDossier.deepTime.stratigraphy?.stage, 'Roadian');
    assert.ok(therapsidaDossier.deepTime.paleogeographySummary?.includes('Karoo Basin'));
    assert.ok(therapsidaDossier.deepTime.discoveryLocation?.includes('Karoo Supergroup'));
    assert.ok(
      therapsidaDossier.traitsAndBiodiversity?.diagnosticTraits.some((t) =>
        t.toLowerCase().includes('secondary palate'),
      ),
    );
    assert.ok(therapsidaDossier.externalLinks.some((l) => l.id === 'wikipedia'));
    assert.ok(therapsidaDossier.externalLinks.some((l) => l.id === 'pbdb'));

    const trex = taxonomyDatabase.getTaxonById('tyrannosaurus-rex');
    assert.ok(trex);
    const trexDossier = buildTaxonDossier(trex);
    assert.ok(trexDossier.deepTime?.localities.some((l) => l.formation.includes('Hell Creek')));
    assert.ok(trexDossier.externalLinks.some((l) => l.id === 'pbdb'));

    const human = taxonomyDatabase.getTaxonById('homo-sapiens');
    assert.ok(human);
    const humanDossier = buildTaxonDossier(human);
    assert.ok(humanDossier.externalLinks.some((l) => l.url.includes('Homo_sapiens')));

    // Fixture online taxon with long multi-sentence description + live enrichment
    const onlineTaxon = makeTaxon({
      id: 'online-987654',
      scientificName: 'Exampleus testicus',
      commonName: 'Example Species',
      isExtinct: false,
      synapomorphy: 'Distinctive dorsal crest',
      description:
        'Exampleus testicus is a medium-sized herbivore of temperate valleys and riparian meadows. It grazes seasonally in cohesive family groups across upland corridors. Fossil teeth suggest its lineage arose during the early Pliocene and diversified across coastal basins before retreating to upland refugia.',
      enrichment: {
        wikiExtract:
          'Exampleus testicus is a medium-sized herbivore of temperate valleys. Additional Wikipedia ecological context covers migration routes.',
        wikipediaUrl: 'https://en.wikipedia.org/wiki/Exampleus_testicus',
        inatId: 554433,
        inatObservationCount: 12345,
        gbifKey: 987654,
        gbifDescendantCount: 14,
        gbifThreatStatuses: ['VU', 'LC'],
        gbifHabitats: ['TERRESTRIAL', 'FRESHWATER'],
        pbdbOccurrenceCount: 28,
        pbdbChildTaxaCount: 3,
        pbdbEarlyInterval: 'Zanclean',
        pbdbLateInterval: 'Holocene',
      },
    });
    const onlineDossier = buildTaxonDossier(onlineTaxon);
    assert.ok(onlineDossier.leadSummary.length <= 260);
    assert.ok(onlineDossier.extendedOverview?.extraDescription?.includes('early Pliocene'));
    assert.ok(onlineDossier.extendedOverview?.wikiExtract?.includes('migration routes'));
    assert.equal(onlineDossier.deepTime?.pbdbOccurrenceCount, 28);
    assert.equal(onlineDossier.deepTime?.pbdbChildTaxaCount, 3);
    assert.equal(onlineDossier.deepTime?.pbdbIntervalSpan, 'Zanclean – Holocene');
    assert.deepEqual(onlineDossier.traitsAndBiodiversity?.threatStatusLabels, [
      'Vulnerable (VU)',
      'Least Concern (LC)',
    ]);
    assert.deepEqual(onlineDossier.traitsAndBiodiversity?.habitatBiomes, [
      'Terrestrial',
      'Freshwater',
    ]);
    assert.ok(onlineDossier.externalLinks.some((l) => l.id === 'gbif'));
    assert.ok(onlineDossier.externalLinks.some((l) => l.id === 'inaturalist'));
  });

  it('absorbTaxa and hydrateAbsorbedCache persist enrichment on seed taxa without clobbering curated fields', () => {
    const db = createTaxonomyDatabase(SEED_TAXA);
    const seedTherapsida = db.getTaxonById('therapsida');
    const seedHuman = db.getTaxonById('homo-sapiens');
    assert.ok(seedTherapsida && seedHuman);

    const incomingTherapsida: TaxonNode = {
      ...seedTherapsida,
      description: 'Overwritten description should be ignored for seed',
      isExtinct: true,
      enrichment: {
        wikiExtract: 'Therapsida is a major clade of eupelycosaurian synapsids.',
        wikipediaUrl: 'https://en.wikipedia.org/wiki/Therapsida',
        pbdbOccurrenceCount: 1500,
      },
      pbdbTaxonNo: 38939,
    };

    const report = db.absorbTaxa([incomingTherapsida]);
    assert.ok(report.updatedCacheCount >= 1);

    const absorbed = db.getTaxonById('therapsida');
    assert.ok(absorbed);
    assert.equal(absorbed.isExtinct, seedTherapsida.isExtinct);
    assert.equal(absorbed.description, seedTherapsida.description);
    assert.equal(absorbed.pbdbTaxonNo, 38939);
    assert.equal(absorbed.enrichment?.pbdbOccurrenceCount, 1500);
    assert.equal(absorbed.enrichment?.wikipediaUrl, 'https://en.wikipedia.org/wiki/Therapsida');

    const db2 = createTaxonomyDatabase(SEED_TAXA);
    db2.hydrateAbsorbedCache({
      version: 1,
      taxa: [
        {
          ...absorbed,
          description: 'Stale cached description must not shadow compiled seed prose',
          imageUrl: null,
        },
        {
          ...seedHuman,
          imageUrl: 'https://upload.wikimedia.org/stale.jpg',
          enrichment: {
            inatObservationCount: 42000,
          },
        },
      ],
      queries: {},
      dynamicChildren: {},
    });

    const rehydratedTherapsida = db2.getTaxonById('therapsida');
    assert.ok(rehydratedTherapsida);
    assert.equal(rehydratedTherapsida.description, seedTherapsida.description);
    assert.equal(rehydratedTherapsida.enrichment?.pbdbOccurrenceCount, 1500);
    assert.equal(rehydratedTherapsida.pbdbTaxonNo, 38939);

    const rehydratedHuman = db2.getTaxonById('homo-sapiens');
    assert.ok(rehydratedHuman);
    assert.equal(rehydratedHuman.imageUrl, seedHuman.imageUrl);
    assert.equal(rehydratedHuman.enrichment?.inatObservationCount, 42000);
  });
});
