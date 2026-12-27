import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { SEED_TAXA_BY_ID } from '../src/data/seedTaxa/index.ts';
import { taxonomyDatabase } from '../src/domain/taxonomyDatabase.ts';
import {
  clampImagePan,
  clampImageZoom,
  computeFocalZoomTransform,
  MAX_IMAGE_ZOOM,
  shouldHandleLightboxWheelZoom,
} from '../src/domain/imageZoomGeometry.ts';
import {
  clearScientificCache,
  getProvenanceLedger,
} from '../src/services/scientificApiClient.ts';
import {
  clearTaxonGalleryCache,
  fetchTaxonGallery,
  getCanonicalMediaDedupeKey,
  getImmediateTaxonGallery,
  isNonRepresentativeGalleryAsset,
  isRecognizedOpenCommonsLicense,
  MAX_GALLERY_ITEMS,
  resolveWikimediaFullResUrl,
} from '../src/services/taxonGalleryService.ts';
import { clearThumbnailCache } from '../src/services/thumbnailService.ts';

interface CapturedFetchCall {
  url: string;
}

const originalFetch = globalThis.fetch;

function installMockFetch(
  handler: (url: string) => Response | Promise<Response>,
): CapturedFetchCall[] {
  const calls: CapturedFetchCall[] = [];
  globalThis.fetch = (async (input: URL | RequestInfo): Promise<Response> => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    calls.push({ url });
    return handler(url);
  }) as typeof fetch;
  return calls;
}

beforeEach(() => {
  clearScientificCache();
  clearThumbnailCache();
  clearTaxonGalleryCache();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  clearScientificCache();
  clearThumbnailCache();
  clearTaxonGalleryCache();
});

describe('Taxon gallery URL deduplication, filtering, and license guards', () => {
  test('getCanonicalMediaDedupeKey unifies Wikimedia steps, thumb host, iNaturalist sizes, and local assets', () => {
    const wmf500 =
      'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Sloth_Photo.jpg/500px-Sloth_Photo.jpg';
    const wmf1280 =
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Sloth_Photo.jpg/1280px-Sloth_Photo.jpg?utm_source=test';
    const wmfOrig =
      'https://upload.wikimedia.org/wikipedia/commons/a/ab/Sloth_Photo.jpg';
    assert.equal(getCanonicalMediaDedupeKey(wmf500), 'wikimedia:sloth_photo.jpg');
    assert.equal(getCanonicalMediaDedupeKey(wmf1280), 'wikimedia:sloth_photo.jpg');
    assert.equal(getCanonicalMediaDedupeKey(wmfOrig), 'wikimedia:sloth_photo.jpg');

    const inatMed =
      'https://inaturalist-open-data.s3.amazonaws.com/photos/987654/medium.jpg';
    const inatLarge =
      'https://static.inaturalist.org/photos/987654/large.jpg';
    assert.equal(getCanonicalMediaDedupeKey(inatMed), 'inat:987654');
    assert.equal(getCanonicalMediaDedupeKey(inatLarge), 'inat:987654');

    assert.equal(
      getCanonicalMediaDedupeKey('/images/taxa/homo-sapiens.webp'),
      'local:homo-sapiens.webp',
    );
  });

  test('isNonRepresentativeGalleryAsset rejects maps, cladograms, SVGs, plaques, portraits, and flags', () => {
    const rejected = [
      'File:Dinosauria_cladogram.svg',
      'File:Range_map_of_Bradypus.png',
      'https://upload.wikimedia.org/wikipedia/commons/a/ab/Tyrannosaurus_distribution_map.jpg',
      'File:Mammalia_phylogenetic_tree.png',
      'File:Charles_Darwin_portrait.jpg',
      'File:Museum_plaque_T_rex.jpg',
      'File:Coat_of_arms_example.png',
      'File:Fossil_stratigraphy_chart.jpg',
      'File:National_flag_stamp.png',
    ];
    for (const candidate of rejected) {
      assert.equal(
        isNonRepresentativeGalleryAsset(candidate),
        true,
        `Expected rejected asset: ${candidate}`,
      );
    }

    const accepted = [
      'File:Sue_TRex_FMNH_2019.jpg',
      'File:Bradypus_variegatus_Costa_Rica.jpg',
      'File:Gorilla_beringei_male.jpg',
      'File:Ginkgo_biloba_autumn_leaves.webp',
    ];
    for (const candidate of accepted) {
      assert.equal(
        isNonRepresentativeGalleryAsset(candidate),
        false,
        `Expected accepted asset: ${candidate}`,
      );
    }
  });

  test('isRecognizedOpenCommonsLicense rejects non-free flags and copyright-only strings', () => {
    assert.equal(isRecognizedOpenCommonsLicense('CC BY-SA 4.0', '', 'false'), true);
    assert.equal(isRecognizedOpenCommonsLicense('CC0', '', ''), true);
    assert.equal(isRecognizedOpenCommonsLicense('Public domain', '', ''), true);
    assert.equal(isRecognizedOpenCommonsLicense('PD-USGov', '', ''), true);
    assert.equal(isRecognizedOpenCommonsLicense('', 'Creative Commons Attribution 3.0', ''), true);

    assert.equal(isRecognizedOpenCommonsLicense('CC BY-SA 4.0', '', 'true'), false);
    assert.equal(isRecognizedOpenCommonsLicense('Fair use', '', ''), false);
    assert.equal(isRecognizedOpenCommonsLicense('All rights reserved', '', ''), false);
    assert.equal(isRecognizedOpenCommonsLicense('', '', ''), false);
    assert.equal(isRecognizedOpenCommonsLicense('© John Doe', '', ''), false);
  });

  test('resolveWikimediaFullResUrl prefers safe originals or official 1280/960px thumb steps', () => {
    const thumb500 =
      'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Dino.jpg/500px-Dino.jpg';
    const origSmall =
      'https://upload.wikimedia.org/wikipedia/commons/a/ab/Dino.jpg';
    assert.equal(
      resolveWikimediaFullResUrl(thumb500, origSmall, 2000, 1500, 2_500_000),
      origSmall,
    );
    // Huge original > 4 MB steps up to 1280px thumbnail instead
    assert.equal(
      resolveWikimediaFullResUrl(thumb500, origSmall, 4000, 3000, 12_000_000),
      'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Dino.jpg/1280px-Dino.jpg',
    );
    // Mid-size image steps up to 960px
    assert.equal(
      resolveWikimediaFullResUrl(thumb500, origSmall, 1024, 768, 6_000_000),
      'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Dino.jpg/960px-Dino.jpg',
    );
  });
});

describe('getImmediateTaxonGallery offline clade sampling', () => {
  test('leaf species keep their primary curated image', () => {
    const sloth = SEED_TAXA_BY_ID['bradypus-variegatus']!;
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const slothGallery = getImmediateTaxonGallery(sloth);
    const trexGallery = getImmediateTaxonGallery(trex);

    assert.equal(slothGallery.length, 1);
    assert.equal(slothGallery[0]!.imageUrl, sloth.media?.imageUrl ?? sloth.imageUrl);
    assert.equal(slothGallery[0]!.representativeTaxon, undefined);

    assert.equal(trexGallery.length, 1);
    assert.equal(trexGallery[0]!.imageUrl, trex.media?.imageUrl ?? trex.imageUrl);
  });

  test('higher clades build multi-branch representative galleries offline and preserve extinct isolation', () => {
    const dinosauria = SEED_TAXA_BY_ID['dinosauria']!;
    const mammalia = SEED_TAXA_BY_ID['mammalia']!;
    const luca = SEED_TAXA_BY_ID['luca']!;

    const dinoGallery = getImmediateTaxonGallery(dinosauria, taxonomyDatabase);
    assert.ok(dinoGallery.length >= 2, `Expected Dinosauria gallery >= 2, got ${dinoGallery.length}`);
    assert.ok(dinoGallery.length <= MAX_GALLERY_ITEMS);

    // Truly extinct higher clades must never sample extant descendants
    const extinctClade = SEED_TAXA_BY_ID['ornithischia'] ?? SEED_TAXA_BY_ID['tyrannosauridae'];
    assert.ok(extinctClade && extinctClade.isExtinct);
    const extinctGallery = getImmediateTaxonGallery(extinctClade, taxonomyDatabase);
    for (const slide of extinctGallery) {
      if (slide.representativeTaxon) {
        assert.equal(
          slide.representativeTaxon.isExtinct,
          true,
          `Extinct clade ${extinctClade.scientificName} must not sample extant representative ${slide.representativeTaxon.scientificName}`,
        );
      }
    }

    const mammalGallery = getImmediateTaxonGallery(mammalia, taxonomyDatabase);
    assert.ok(mammalGallery.length >= 3, `Expected Mammalia gallery >= 3, got ${mammalGallery.length}`);

    const lucaGallery = getImmediateTaxonGallery(luca, taxonomyDatabase);
    assert.ok(lucaGallery.length >= 2, `Expected LUCA gallery >= 2, got ${lucaGallery.length}`);
    assert.equal(lucaGallery[0]!.imageUrl, luca.media?.imageUrl ?? luca.imageUrl);
  });
});

describe('fetchTaxonGallery online enrichment & safety guards', () => {
  test('extant family fetches iNaturalist taxon_photos (skipping null license & bad hosts) + Commons + provenance', async () => {
    const hominidae = SEED_TAXA_BY_ID['hominidae']!;
    const calls = installMockFetch((url) => {
      if (url.includes('api.inaturalist.org/v1/taxa?q=')) {
        return new Response(
          JSON.stringify({
            results: [
              { id: 99999, name: 'Hominidae', iconic_taxon_name: 'Plantae' }, // wrong kingdom ignored
              { id: 43583, name: 'Hominidae', iconic_taxon_name: 'Mammalia' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('api.inaturalist.org/v1/taxa/43583')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 43583,
                name: 'Hominidae',
                default_photo: {
                  id: 101,
                  license_code: null, // All-Rights-Reserved rejected
                  medium_url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/101/medium.jpg',
                },
                taxon_photos: [
                  {
                    photo: {
                      id: 102,
                      license_code: 'cc-by',
                      attribution: '(c) Alice, some rights reserved',
                      medium_url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/102/medium.jpg',
                      large_url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/102/large.jpg',
                      native_page_url: 'https://www.inaturalist.org/photos/102',
                    },
                  },
                  {
                    photo: {
                      id: 103,
                      license_code: 'cc-by',
                      medium_url: 'https://evil.example.com/photos/103/medium.jpg', // disallowed host rejected
                    },
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('api.inaturalist.org/v1/taxa?taxon_id=43583')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 43584,
                name: 'Pongo abelii',
                preferred_common_name: 'Sumatran orangutan',
                iconic_taxon_name: 'Mammalia',
                extinct: false,
                default_photo: {
                  id: 201,
                  license_code: 'cc0',
                  attribution: 'Bob (CC0)',
                  medium_url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/201/medium.jpg',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('commons.wikimedia.org/w/api.php')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: [
                {
                  pageid: 1,
                  title: 'File:Hominidae_range_map.png', // excluded map
                  imageinfo: [
                    {
                      mime: 'image/png',
                      width: 800,
                      height: 600,
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Hominidae_range_map.png/500px-Hominidae_range_map.png',
                      extmetadata: { LicenseShortName: { value: 'CC0' } },
                    },
                  ],
                },
                {
                  pageid: 2,
                  title: 'File:Great_apes_collage.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      width: 1600,
                      height: 1000,
                      size: 1_800_000,
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/22/Great_apes_collage.jpg/500px-Great_apes_collage.jpg',
                      url: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Great_apes_collage.jpg',
                      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Great_apes_collage.jpg',
                      extmetadata: {
                        Artist: { value: 'Carol Photographer' },
                        LicenseShortName: { value: 'CC BY-SA 4.0' },
                        NonFree: { value: 'false' },
                      },
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ query: { pages: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const slides = await fetchTaxonGallery(hominidae);
    assert.ok(slides.length >= 3);
    assert.ok(slides.every((s) => !s.imageUrl.includes('evil.example.com')));
    assert.ok(slides.every((s) => !s.imageUrl.includes('/photos/101/')));
    assert.ok(slides.every((s) => !s.imageUrl.includes('range_map')));
    assert.ok(slides.some((s) => s.imageUrl.includes('/photos/102/') && s.fullImageUrl?.includes('/large.jpg')));
    assert.ok(slides.some((s) => s.imageUrl.includes('Great_apes_collage.jpg')));
    assert.ok(getProvenanceLedger().length >= 1);
    assert.ok(calls.some((c) => c.url.includes('api.inaturalist.org')));
    assert.ok(calls.some((c) => c.url.includes('commons.wikimedia.org')));

    // Cache hit avoids redundant fetches, and clearThumbnailCache clears gallery cache too
    const callsBeforeRepeat = calls.length;
    const provBeforeRepeat = getProvenanceLedger().length;
    await fetchTaxonGallery(hominidae);
    assert.equal(calls.length, callsBeforeRepeat);
    assert.equal(getProvenanceLedger().length, provBeforeRepeat);

    clearThumbnailCache();
    await fetchTaxonGallery(hominidae);
    // Gallery cache cleared so service re-queries auditedScientificFetch (hitting API cache)
    assert.ok(getProvenanceLedger().length > provBeforeRepeat);

    clearThumbnailCache();
    clearScientificCache();
    await fetchTaxonGallery(hominidae);
    assert.ok(calls.length > callsBeforeRepeat);
  });

  test('extinct taxon skips unvetted iNaturalist queries and resolves Wikimedia Commons paleontology media', async () => {
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const calls = installMockFetch((url) => {
      if (url.includes('commons.wikimedia.org/w/api.php')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: [
                {
                  pageid: 9,
                  title: 'File:Sue_TRex_FMNH_2019.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      width: 2000,
                      height: 1200,
                      size: 2_100_000,
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/99/Sue_TRex_FMNH_2019.jpg/500px-Sue_TRex_FMNH_2019.jpg',
                      url: 'https://upload.wikimedia.org/wikipedia/commons/9/99/Sue_TRex_FMNH_2019.jpg',
                      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Sue_TRex_FMNH_2019.jpg',
                      extmetadata: {
                        Artist: { value: 'Field Museum Visitor' },
                        LicenseShortName: { value: 'CC BY 4.0' },
                        NonFree: { value: 'false' },
                        ImageDescription: { value: 'Mounted skeleton of Tyrannosaurus rex specimen Sue' },
                      },
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const slides = await fetchTaxonGallery(trex);
    assert.equal(
      calls.some((c) => c.url.includes('api.inaturalist.org')),
      false,
      'Extinct taxa must skip unvetted iNaturalist field-observation expansion',
    );
    assert.equal(slides[0]!.imageUrl, trex.media?.imageUrl ?? trex.imageUrl);
    assert.ok(slides.some((s) => s.imageUrl.includes('Sue_TRex_FMNH_2019.jpg')));
  });
});

describe('imageZoomGeometry focal-point pinch zoom and pan clamping', () => {
  test('clampImageZoom enforces [1, MAX_IMAGE_ZOOM] and handles invalid inputs', () => {
    assert.equal(clampImageZoom(0.4), 1);
    assert.equal(clampImageZoom(1), 1);
    assert.equal(clampImageZoom(2.3456), 2.346);
    assert.equal(clampImageZoom(99), MAX_IMAGE_ZOOM);
    assert.equal(clampImageZoom(Number.NaN), 1);
    assert.equal(clampImageZoom(Number.POSITIVE_INFINITY), 1);
  });

  test('clampImagePan recenters at 1x and bounds pan for both full-bleed and letterboxed images', () => {
    assert.deepEqual(clampImagePan(120, -80, 1, 400, 300, 400, 600), { panX: 0, panY: 0 });
    // At 2x zoom: base 400x300 in 400x600 viewport -> maxPanX = 200, maxPanY = 150
    assert.deepEqual(clampImagePan(350, -350, 2, 400, 300, 400, 600), {
      panX: 200,
      panY: -150,
    });
    // At 3x zoom: base 400x300 -> 1200x900 in 400x600 -> maxPanX = 400, maxPanY = 300
    assert.deepEqual(clampImagePan(-500, 500, 3, 400, 300, 400, 600), {
      panX: -400,
      panY: 300,
    });
  });

  test('computeFocalZoomTransform keeps the pinched point stationary and resets at 1x', () => {
    // Focal point at (+50, -40) from center while zooming 1x -> 2x shifts pan to (-50, +40)
    const zoomedIn = computeFocalZoomTransform({
      currentZoom: 1,
      currentPanX: 0,
      currentPanY: 0,
      nextZoomRaw: 2,
      focalOffsetX: 50,
      focalOffsetY: -40,
      baseWidth: 800,
      baseHeight: 600,
      viewportWidth: 800,
      viewportHeight: 600,
    });
    assert.deepEqual(zoomedIn, { zoom: 2, panX: -50, panY: 40 });

    // Pinching back down to 1x resets cleanly to origin
    const reset = computeFocalZoomTransform({
      currentZoom: zoomedIn.zoom,
      currentPanX: zoomedIn.panX,
      currentPanY: zoomedIn.panY,
      nextZoomRaw: 0.85,
      focalOffsetX: 50,
      focalOffsetY: -40,
      baseWidth: 800,
      baseHeight: 600,
      viewportWidth: 800,
      viewportHeight: 600,
    });
    assert.deepEqual(reset, { zoom: 1, panX: 0, panY: 0 });
  });

  test('shouldHandleLightboxWheelZoom allows horizontal swipes at 1x and captures wheel while zoomed or pinching', () => {
    // Trackpad pinch (ctrlKey / metaKey) always zooms when deltaY is non-zero
    assert.equal(
      shouldHandleLightboxWheelZoom({
        deltaX: 12,
        deltaY: -4,
        ctrlKey: true,
        metaKey: false,
        currentZoom: 1,
      }),
      true,
    );
    assert.equal(
      shouldHandleLightboxWheelZoom({
        deltaX: 0,
        deltaY: 0,
        ctrlKey: true,
        metaKey: false,
        currentZoom: 1,
      }),
      false,
    );

    // Horizontal two-finger trackpad swipe at 1x passes through to scroll-snap carousel
    assert.equal(
      shouldHandleLightboxWheelZoom({
        deltaX: 60,
        deltaY: -2,
        ctrlKey: false,
        metaKey: false,
        currentZoom: 1,
      }),
      false,
    );

    // Sub-threshold vertical trackpad jitter at 1x does not zoom-lock
    assert.equal(
      shouldHandleLightboxWheelZoom({
        deltaX: 0,
        deltaY: 2.5,
        ctrlKey: false,
        metaKey: false,
        currentZoom: 1,
      }),
      false,
    );

    // Deliberate vertical wheel delta at 1x zooms the image
    assert.equal(
      shouldHandleLightboxWheelZoom({
        deltaX: 0,
        deltaY: -12,
        ctrlKey: false,
        metaKey: false,
        currentZoom: 1,
      }),
      true,
    );

    // While zoomed in (> 1.01), capture all wheel events so track does not scroll sideways
    assert.equal(
      shouldHandleLightboxWheelZoom({
        deltaX: 40,
        deltaY: 0,
        ctrlKey: false,
        metaKey: false,
        currentZoom: 2,
      }),
      true,
    );
  });
});
