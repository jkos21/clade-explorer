import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { SEED_PALEO_LOCALITIES } from '../src/data/canonicalSplits.ts';
import { SEED_TAXA_BY_ID } from '../src/data/seedTaxa/index.ts';
import type { PaleoLocality } from '../src/types/lineage.ts';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  computeAtlasViewBox,
  naturalEarthWidthFactor,
  svgYToLat,
  toSvgX,
  toSvgY,
} from '../src/domain/paleoProjection.ts';
import {
  buildDriftArcSvgPath,
  clusterProjectedLocalities,
  computeGreatCircleDriftKm,
  filterLocalitiesForHorizon,
  getPaleogeographyEraData,
  projectLocalityAtAge,
  projectLocalityForPresentation,
  selectMapLocalitiesForView,
} from '../src/views/paleoOutlines.ts';

describe('Continuous multi-keyframe paleogeographic atlas', () => {
  test('returns valid era data across Precambrian, Paleozoic, Mesozoic, and Cenozoic', () => {
    const modern = getPaleogeographyEraData(0);
    assert.equal(modern.epochLabel, 'Modern Continents');
    assert.ok(modern.configurationName.includes('Modern Cenozoic'));
    assert.ok(modern.svgContent.includes('North America'));
    assert.ok(modern.svgContent.includes('South America'));
    assert.ok(modern.svgContent.includes('Africa'));
    assert.ok(modern.svgContent.includes('Eurasia'));
    assert.ok(modern.svgContent.includes('Australia'));
    assert.ok(modern.svgContent.includes('Antarctica'));
    assert.ok(modern.svgContent.includes('Greenland'));
    assert.ok(modern.svgContent.includes('India'));
    assert.ok(modern.icsColorHex.startsWith('#'));

    const cretaceous = getPaleogeographyEraData(67);
    assert.equal(cretaceous.epochLabel, 'Cretaceous Seaways');
    assert.ok(cretaceous.svgContent.includes('Laramidia'));
    assert.ok(cretaceous.svgContent.includes('Appalachia'));
    assert.ok(cretaceous.svgContent.includes('Western Interior Seaway'));
    assert.ok(cretaceous.svgContent.includes('South Atlantic'));
    assert.ok(cretaceous.svgContent.includes('India (Drifting)'));

    const jurassic = getPaleogeographyEraData(150);
    assert.equal(jurassic.epochLabel, 'Laurasia & Gondwana');
    assert.ok(jurassic.svgContent.includes('LAURASIA'));
    assert.ok(jurassic.svgContent.includes('GONDWANA'));
    assert.ok(jurassic.svgContent.includes('Tethys'));

    const permian = getPaleogeographyEraData(270);
    assert.equal(permian.epochLabel, 'Pangaea Supercontinent');
    assert.ok(permian.svgContent.includes('PANGAEA'));
    assert.ok(permian.svgContent.includes('PANTHALASSA'));
    assert.ok(permian.svgContent.includes('Paleo-Tethys'));

    const devonian = getPaleogeographyEraData(375);
    assert.equal(devonian.epochLabel, 'Devonian Continents');
    assert.ok(devonian.configurationName.includes('Euramerica'));

    const cambrian = getPaleogeographyEraData(508);
    assert.equal(cambrian.epochLabel, 'Cambrian Seas');
    assert.ok(cambrian.configurationName.includes('Iapetus'));

    const snowball = getPaleogeographyEraData(700);
    assert.ok(snowball.svgContent.includes('SNOWBALL EARTH'));

    const rodinia = getPaleogeographyEraData(1000);
    assert.equal(rodinia.epochLabel, 'Precambrian Cratons');
    assert.ok(rodinia.svgContent.includes('RODINIA'));
    assert.ok(rodinia.svgContent.includes('Mirovia'));
    assert.ok(rodinia.svgContent.includes('Laurentia'));
  });

  test('produces continuous tectonic motion across distinct ages within the same era', () => {
    assert.notEqual(getPaleogeographyEraData(0).svgContent, getPaleogeographyEraData(20).svgContent);
    assert.notEqual(getPaleogeographyEraData(20).svgContent, getPaleogeographyEraData(45).svgContent);
    assert.notEqual(getPaleogeographyEraData(68).svgContent, getPaleogeographyEraData(95).svgContent);
    assert.notEqual(getPaleogeographyEraData(152).svgContent, getPaleogeographyEraData(215).svgContent);
    assert.notEqual(getPaleogeographyEraData(270).svgContent, getPaleogeographyEraData(375).svgContent);
    assert.notEqual(getPaleogeographyEraData(375).svgContent, getPaleogeographyEraData(508).svgContent);
  });

  test('hideOfflineLandmasses omits offline landmass polygons while keeping ocean, graticule, and labels', () => {
    const withOffline = getPaleogeographyEraData(67);
    const liveOverlay = getPaleogeographyEraData(67, { hideOfflineLandmasses: true });
    assert.ok(withOffline.svgContent.includes('class="atlas-landmasses"'));
    assert.equal(liveOverlay.svgContent.includes('class="atlas-landmasses"'), false);
    assert.ok(liveOverlay.svgContent.includes('atlasOceanGrad'));
    assert.ok(liveOverlay.svgContent.includes('atlas-graticule'));
    assert.ok(liveOverlay.svgContent.includes('Tethys Ocean'));
  });

  test('all era SVGs contain valid path coordinates without NaN, undefined, or null', () => {
    const testAges = [0, 15, 34, 45, 65, 67, 95, 145, 150, 200, 252, 280, 315, 375, 450, 508, 542, 700, 1000, 2450, 4200];
    for (const age of testAges) {
      const data = getPaleogeographyEraData(age);
      assert.ok(data.svgContent.length > 500, `Expected rich SVG for age ${age}`);
      assert.ok(!data.svgContent.includes('NaN'), `SVG for age ${age} contains NaN`);
      assert.ok(!data.svgContent.includes('undefined'), `SVG for age ${age} contains undefined`);
      assert.ok(!data.svgContent.includes('null'), `SVG for age ${age} contains null`);
    }
  });
});

describe('Dynamic locality projection, filtering, and clustering', () => {
  test('projectLocalityAtAge smoothly drifts Texas Dimetrodon from equatorial Pangaea to modern Texas', () => {
    const dimetrodon = SEED_PALEO_LOCALITIES.find((l) => l.occurrenceId === 'seed_texas_dimetrodon');
    assert.ok(dimetrodon);

    const atPermian = projectLocalityAtAge(dimetrodon, 280);
    assert.equal(atPermian.lat, dimetrodon.paleoLat);
    assert.equal(atPermian.lng, dimetrodon.paleoLng);
    assert.ok(atPermian.driftKm > 5000, `Expected large continental drift, got ${atPermian.driftKm} km`);

    const atModern = projectLocalityAtAge(dimetrodon, 0);
    assert.equal(atModern.lat, dimetrodon.modernLat);
    assert.equal(atModern.lng, dimetrodon.modernLng);

    const atMidpoint = projectLocalityAtAge(dimetrodon, 140);
    assert.ok(atMidpoint.lat > dimetrodon.paleoLat && atMidpoint.lat < dimetrodon.modernLat);
    assert.ok(atMidpoint.lng < dimetrodon.paleoLng && atMidpoint.lng > dimetrodon.modernLng);

    const driftArc = buildDriftArcSvgPath(
      atPermian.paleoX,
      atPermian.paleoY,
      atPermian.modernX,
      atPermian.modernY,
    );
    assert.ok(driftArc.startsWith('M'));
    assert.equal(driftArc.includes('NaN'), false);
  });

  test('antimeridian-safe interpolation and drift arc avoid cross-map streaks', () => {
    const crossDateline: PaleoLocality = {
      occurrenceId: 'test_dateline',
      taxonName: 'Testus pacificus',
      modernLat: 10,
      modernLng: 175,
      paleoLat: 10,
      paleoLng: -175,
      ageMa: 100,
    };
    const mid = projectLocalityAtAge(crossDateline, 50);
    assert.ok(Math.abs(Math.abs(mid.lng) - 180) < 0.01, `Expected dateline midpoint near ±180, got ${mid.lng}`);
    const km = computeGreatCircleDriftKm(10, -175, 10, 175);
    assert.ok(km < 1200, `Expected short Pacific great-circle distance, got ${km} km`);

    const arc = buildDriftArcSvgPath(mid.paleoX, mid.paleoY, mid.modernX, mid.modernY);
    assert.equal(arc.split('M').length - 1, 2, 'Expected two edge-clipped segments across antimeridian');
  });

  test('filterLocalitiesForHorizon dynamically updates visible sites across 508 -> 375 -> 280 -> 150 -> 67 -> 0.05 Ma', () => {
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;

    assert.ok(SEED_PALEO_LOCALITIES.length >= 30);

    const cambrianNames = filterLocalitiesForHorizon(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 508,
      periodFilter: 'Cambrian',
      focalTaxon: human,
      mode: 'horizon',
    }).map((i) => i.locality.taxonName);
    assert.ok(cambrianNames.includes('Anomalocaris canadensis'));
    assert.equal(cambrianNames.includes('Tyrannosaurus rex'), false);

    const devonianNames = filterLocalitiesForHorizon(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 375,
      periodFilter: 'Devonian',
      focalTaxon: human,
      mode: 'horizon',
    }).map((i) => i.locality.taxonName);
    assert.ok(devonianNames.includes('Tiktaalik roseae'));
    assert.ok(devonianNames.includes('Dunkleosteus terrelli'));

    const permianNames = filterLocalitiesForHorizon(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 280,
      periodFilter: 'Permian',
      focalTaxon: human,
      mode: 'horizon',
    }).map((i) => i.locality.taxonName);
    assert.ok(permianNames.includes('Dimetrodon grandis'));

    const jurassicNames = filterLocalitiesForHorizon(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 150,
      periodFilter: 'Jurassic',
      focalTaxon: human,
      mode: 'horizon',
    }).map((i) => i.locality.taxonName);
    assert.ok(jurassicNames.includes('Archaeopteryx lithographica'));
    assert.ok(jurassicNames.includes('Allosaurus fragilis'));

    const cretaceousNames = filterLocalitiesForHorizon(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 67,
      periodFilter: 'Cretaceous',
      focalTaxon: trex,
      mode: 'horizon',
    }).map((i) => i.locality.taxonName);
    assert.ok(cretaceousNames.includes('Tyrannosaurus rex'));
    assert.ok(cretaceousNames.includes('Tarbosaurus bataar'));

    const pleistoceneNames = filterLocalitiesForHorizon(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 0.05,
      periodFilter: 'Quaternary-Modern',
      focalTaxon: human,
      mode: 'horizon',
    }).map((i) => i.locality.taxonName);
    assert.ok(pleistoceneNames.includes('Smilodon fatalis'));
    assert.ok(pleistoceneNames.includes('Homo neanderthalensis'));
  });

  test('clusterProjectedLocalities collapses 25 co-located Hell Creek records into one cluster without overlapping labels', () => {
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const denseRecords: PaleoLocality[] = Array.from({ length: 25 }, (_, i) => ({
      occurrenceId: `hc_${i}`,
      taxonName: 'Tyrannosaurus rex',
      cladeId: 'tyrannosaurus-rex',
      modernLat: 47.5 + (i % 5) * 0.05,
      modernLng: -106.9 + Math.floor(i / 5) * 0.05,
      paleoLat: 52.4 + (i % 5) * 0.05,
      paleoLng: -84.2 + Math.floor(i / 5) * 0.05,
      ageMa: 66.8,
      formation: 'Hell Creek Formation',
    }));

    const filtered = filterLocalitiesForHorizon(denseRecords, {
      scrubbedAgeMa: 66.8,
      periodFilter: 'all',
      focalTaxon: trex,
      mode: 'horizon',
    });
    const clusters = clusterProjectedLocalities(filtered, 16, 8);
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0]!.count, 25);
    assert.equal(clusters[0]!.hasFocal, true);
    assert.notEqual(clusters[0]!.labelSide, 'none');
  });

  test('27.9 Ma Oligocene horizon with Homo sapiens focal taxon excludes Homo sapiens and Australopithecus sites', () => {
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;
    const syntheticWithCoarsePbdb: PaleoLocality[] = [
      ...SEED_PALEO_LOCALITIES,
      {
        occurrenceId: 'pbdb_coarse_plio_holocene',
        taxonName: 'Homo sapiens',
        cladeId: 'homo-sapiens',
        modernLat: -0.8,
        modernLng: 29.6,
        paleoLat: -0.8,
        paleoLng: 29.6,
        ageMa: 2.7,
        formation: 'Pliocene',
      },
      {
        occurrenceId: 'pbdb_coarse_pleistocene',
        taxonName: 'Homo sapiens',
        cladeId: 'homo-sapiens',
        modernLat: -0.8,
        modernLng: 29.6,
        paleoLat: -0.8,
        paleoLng: 29.6,
        ageMa: 1.3,
        formation: 'Pleistocene',
      },
    ];

    const names = filterLocalitiesForHorizon(syntheticWithCoarsePbdb, {
      scrubbedAgeMa: 27.9,
      periodFilter: 'Paleogene-Neogene',
      focalTaxon: human,
      mode: 'horizon',
    }).map((item) => item.locality.taxonName);

    assert.ok(names.includes('Aegyptopithecus zeuxis'), 'Expected 30 Ma Oligocene Aegyptopithecus at 27.9 Ma');
    assert.equal(names.includes('Homo sapiens'), false, 'Homo sapiens must not leak onto 27.9 Ma horizon');
    assert.equal(names.includes('Australopithecus afarensis'), false, '3.2 Ma Australopithecus must not leak onto 27.9 Ma horizon');
  });

  test('Natural Earth projection tapers poles cleanly and keeps polar heights aligned with [0..360]', () => {
    assert.equal(toSvgY(90), 0);
    assert.equal(toSvgY(0), MAP_HEIGHT / 2);
    assert.equal(toSvgY(-90), MAP_HEIGHT);

    const poleSpan = toSvgX(180, -90) - toSvgX(-180, -90);
    assert.ok(poleSpan < MAP_WIDTH * 0.6, `Expected polar width taper < 60% of ${MAP_WIDTH}, got ${poleSpan}`);
    assert.ok(naturalEarthWidthFactor(0) === 1);
    assert.ok(naturalEarthWidthFactor(-90) < 0.6);

    for (const age of [0, 27.9, 67, 152, 260, 375]) {
      const era = getPaleogeographyEraData(age);
      assert.ok(era.svgContent.includes('atlasWorldClip'));
      assert.ok(era.svgContent.includes('Antarctica') || age > 145);
      assert.equal(era.svgContent.includes('NaN'), false, `Unexpected NaN at ${age} Ma`);
    }
  });

  test('filterLocalitiesForHorizon safely skips malformed localities missing taxonName', () => {
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;
    const malformed = {
      occurrenceId: 'bad_pbdb_row',
      taxonName: undefined as unknown as string,
      modernLat: 10,
      modernLng: 20,
      paleoLat: 10,
      paleoLng: 20,
      ageMa: 0.25,
    };

    const filtered = filterLocalitiesForHorizon([malformed, ...SEED_PALEO_LOCALITIES], {
      scrubbedAgeMa: 0.25,
      periodFilter: 'Quaternary-Modern',
      focalTaxon: human,
      mode: 'horizon',
    });

    assert.ok(filtered.length > 0);
    assert.equal(filtered.some((item) => item.locality.occurrenceId === 'bad_pbdb_row'), false);
  });

  test('Natural Earth B0..B4 vertical polynomial preserves bounds, symmetry, monotonicity, and svgYToLat round-trip', () => {
    assert.equal(toSvgY(90), 0);
    assert.equal(toSvgY(0), MAP_HEIGHT / 2);
    assert.equal(toSvgY(-90), MAP_HEIGHT);

    const testLats = [-85, -75, -60, -45, -30, -15, 0, 15, 30, 45, 60, 75, 85];
    for (const lat of testLats) {
      const yPos = toSvgY(Math.abs(lat));
      const yNeg = toSvgY(-Math.abs(lat));
      assert.ok(
        Math.abs(yPos + yNeg - MAP_HEIGHT) <= 0.11,
        `Expected vertical symmetry for ±${Math.abs(lat)}°: ${yPos} + ${yNeg} != ${MAP_HEIGHT}`,
      );

      const recovered = svgYToLat(toSvgY(lat));
      assert.ok(
        Math.abs(recovered - lat) <= 0.35,
        `Expected svgYToLat(toSvgY(${lat})) ≈ ${lat}, got ${recovered}`,
      );
    }

    for (let i = 1; i < testLats.length; i++) {
      assert.ok(
        toSvgY(testLats[i]!) < toSvgY(testLats[i - 1]!),
        `Expected strict monotonic decrease from ${testLats[i - 1]}° to ${testLats[i]}°`,
      );
    }

    // Natural Earth compresses high latitudes relative to equatorial latitude spacing
    const lowSpan = Math.abs(toSvgY(30) - toSvgY(0));
    const highSpan = Math.abs(toSvgY(90) - toSvgY(60));
    assert.ok(
      highSpan < lowSpan,
      `Expected polar 30° band (${highSpan}) to compress relative to equatorial 30° band (${lowSpan})`,
    );
  });

  test('computeAtlasViewBox expands vertical height on portrait mobile fullscreen zooms and clamps bounds', () => {
    const pixelAspect = 0.49;

    const z1 = computeAtlasViewBox(1, { cx: MAP_WIDTH / 2, cy: MAP_HEIGHT / 2 }, pixelAspect);
    assert.equal(z1.viewW, MAP_WIDTH);
    assert.equal(z1.viewH, MAP_HEIGHT);

    const z3 = computeAtlasViewBox(3, { cx: 1000, cy: -50 }, pixelAspect);
    assert.equal(z3.viewW, 240);
    assert.equal(z3.viewH, MAP_HEIGHT);
    assert.ok(z3.viewX >= 0 && z3.viewX + z3.viewW <= MAP_WIDTH);
    assert.ok(z3.viewY >= 0 && z3.viewY + z3.viewH <= MAP_HEIGHT);

    const z5 = computeAtlasViewBox(5, { cx: 10, cy: 10 }, pixelAspect);
    assert.equal(z5.viewW, 144);
    assert.ok(
      Math.abs(z5.viewH - 144 / pixelAspect) < 0.5,
      `Expected portrait zoom-5 viewH ≈ ${(144 / pixelAspect).toFixed(1)}, got ${z5.viewH}`,
    );
    assert.equal(z5.viewX, 0);
    assert.equal(z5.viewY, 0);
  });

  test('selectMapLocalitiesForView defaults to focal fossils only, tracks post-extinction to 0 Ma, and hides pre-origin', () => {
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;

    const atExtinction = selectMapLocalitiesForView(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 66,
      focalTaxon: trex,
      focalEarlyAgeMa: 68,
      focalLateAgeMa: 66,
      showContemporaries: false,
      presentation: { mode: 'offline' },
    });
    assert.equal(atExtinction.length, 1);
    assert.equal(atExtinction[0]!.locality.taxonName, 'Tyrannosaurus rex');
    assert.equal(atExtinction[0]!.pinState, 'focal-living');

    const at35 = selectMapLocalitiesForView(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 35,
      focalTaxon: trex,
      focalEarlyAgeMa: 68,
      focalLateAgeMa: 66,
      showContemporaries: false,
      presentation: { mode: 'offline' },
    });
    assert.equal(at35.length, 1);
    assert.equal(at35[0]!.pinState, 'tracked-fossil');

    const atModern = selectMapLocalitiesForView(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 0,
      focalTaxon: trex,
      focalEarlyAgeMa: 68,
      focalLateAgeMa: 66,
      showContemporaries: false,
      presentation: { mode: 'offline' },
    });
    assert.equal(atModern.length, 1);
    assert.equal(atModern[0]!.pinState, 'modern-dig-site');
    assert.equal(atModern[0]!.projected.lat, 47.5);
    assert.equal(atModern[0]!.projected.lng, -106.9);

    const preOrigin = selectMapLocalitiesForView(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 100,
      focalTaxon: trex,
      focalEarlyAgeMa: 68,
      focalLateAgeMa: 66,
      showContemporaries: false,
      presentation: { mode: 'offline' },
    });
    assert.equal(preOrigin.length, 0, 'Unoriginated T. rex must not appear at 100 Ma');

    const withContemporaries = selectMapLocalitiesForView(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 66,
      focalTaxon: trex,
      focalEarlyAgeMa: 68,
      focalLateAgeMa: 66,
      showContemporaries: true,
      presentation: { mode: 'offline' },
    });
    assert.ok(withContemporaries.some((i) => i.pinState === 'contemporary' && i.locality.taxonName === 'Triceratops horridus'));

    const postKpgContemporaries = selectMapLocalitiesForView(SEED_PALEO_LOCALITIES, {
      scrubbedAgeMa: 63,
      focalTaxon: trex,
      focalEarlyAgeMa: 68,
      focalLateAgeMa: 66,
      showContemporaries: true,
      presentation: { mode: 'offline' },
    });
    assert.equal(
      postKpgContemporaries.some((i) => i.locality.taxonName === 'Triceratops horridus'),
      false,
      'Cretaceous contemporaries must not leak across K-Pg boundary into 63 Ma Paleogene',
    );
  });

  test('projectLocalityForPresentation aligns pins to offline plate transform and HD GPlates MERDITH2021 coords', () => {
    const hellCreek = SEED_PALEO_LOCALITIES.find((l) => l.occurrenceId === 'seed_hell_creek_trex')!;
    assert.ok(hellCreek);

    const offline66 = projectLocalityForPresentation(hellCreek, 66, { mode: 'offline' });
    const offline35 = projectLocalityForPresentation(hellCreek, 35, { mode: 'offline' });
    const offline0 = projectLocalityForPresentation(hellCreek, 0, { mode: 'offline' });

    assert.equal(offline0.lat, 47.5);
    assert.equal(offline0.lng, -106.9);
    assert.ok(offline35.lng < offline66.lng && offline35.lng > offline0.lng, 'Offline pin must drift smoothly westward from 66 -> 35 -> 0 Ma');

    const hdMap = new Map<string, readonly [number, number] | null>([
      ['-106.9,47.5', [-67.67, 54.38]],
    ]);
    const hd66 = projectLocalityForPresentation(hellCreek, 66, {
      mode: 'gplates-hd',
      reconstructedPoints: hdMap,
    });
    assert.equal(hd66.lng, -67.67);
    assert.equal(hd66.lat, 54.38);
    assert.equal(hd66.paleoX, hd66.x);
    assert.equal(hd66.paleoY, hd66.y);
  });
});
