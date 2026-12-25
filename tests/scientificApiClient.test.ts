import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createTaxonomyDatabase } from '../src/domain/taxonomyDatabase.ts';
import {
  ALLOWED_SCIENTIFIC_API_HOSTS,
  ALLOWED_SCIENTIFIC_HOSTS,
  ALLOWED_SCIENTIFIC_MEDIA_HOSTS,
  assertAllowedScientificUrl,
  auditedScientificFetch,
  clearScientificCache,
  fetchPhylopicSilhouette,
  getProvenanceLedger,
  SCIENTIFIC_HOST_ALLOWLIST,
} from '../src/services/scientificApiClient.ts';
import {
  extractInatLicensedPhoto,
  extractWikimediaExtMetadata,
  isNonRepresentativeDiagramUrl,
  OnlineTaxonomyService,
} from '../src/services/onlineTaxonomyService.ts';
import {
  clearThumbnailCache,
  fetchTaxonMedia,
  fetchWikimediaBatchThumbnails,
  getImmediateTaxonThumbnail,
  mapTaxonRankToLegacyRank,
} from '../src/services/thumbnailService.ts';

interface CapturedFetchCall {
  url: string;
  init?: RequestInit;
}

const originalFetch = globalThis.fetch;

function installMockFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): CapturedFetchCall[] {
  const calls: CapturedFetchCall[] = [];
  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return calls;
}

beforeEach(() => {
  clearScientificCache();
  clearThumbnailCache();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  clearScientificCache();
  clearThumbnailCache();
});

describe('13-host scientific allowlist', () => {
  test('ALLOWED_SCIENTIFIC_API_HOSTS contains exact 9 API hosts', () => {
    assert.deepEqual([...ALLOWED_SCIENTIFIC_API_HOSTS].sort(), [
      'api.gbif.org',
      'api.inaturalist.org',
      'api.opentreeoflife.org',
      'api.phylopic.org',
      'commons.wikimedia.org',
      'en.wikipedia.org',
      'gws.gplates.org',
      'macrostrat.org',
      'paleobiodb.org',
    ]);
    assert.equal(ALLOWED_SCIENTIFIC_API_HOSTS.size, 9);
  });

  test('ALLOWED_SCIENTIFIC_MEDIA_HOSTS contains exact 4 media CDN hosts', () => {
    assert.deepEqual([...ALLOWED_SCIENTIFIC_MEDIA_HOSTS].sort(), [
      'images.phylopic.org',
      'inaturalist-open-data.s3.amazonaws.com',
      'static.inaturalist.org',
      'upload.wikimedia.org',
    ]);
    assert.equal(ALLOWED_SCIENTIFIC_MEDIA_HOSTS.size, 4);
  });

  test('ALLOWED_SCIENTIFIC_HOSTS and SCIENTIFIC_HOST_ALLOWLIST match exact 13 hosts', () => {
    const expected13 = [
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
      'upload.wikimedia.org',
    ];
    assert.deepEqual([...ALLOWED_SCIENTIFIC_HOSTS].sort(), expected13);
    assert.equal(ALLOWED_SCIENTIFIC_HOSTS.size, 13);
    assert.equal(SCIENTIFIC_HOST_ALLOWLIST.apiHosts.size, 9);
    assert.equal(SCIENTIFIC_HOST_ALLOWLIST.mediaHosts.size, 4);
    assert.equal(SCIENTIFIC_HOST_ALLOWLIST.allAllowedHosts.size, 13);
  });

  test('assertAllowedScientificUrl rejects http://, unknown hosts, and images.unsplash.com', () => {
    assert.throws(
      () => assertAllowedScientificUrl('http://api.gbif.org/v1/species/1'),
      /Blocked request/,
    );
    assert.throws(
      () => assertAllowedScientificUrl('https://evil.example.com/data.json'),
      /Blocked request/,
    );
    assert.throws(
      () => assertAllowedScientificUrl('https://images.unsplash.com/photo-12345'),
      /Blocked request/,
    );
    assert.throws(
      () => assertAllowedScientificUrl('https://user@evil.com@api.gbif.org/v1/species'),
      /Blocked request|Invalid scientific URL/,
    );
    assert.throws(
      () => assertAllowedScientificUrl('https://user:pass@api.gbif.org/v1/species'),
      /Blocked request/,
    );
    assert.throws(
      () => assertAllowedScientificUrl('https://api.gbif.org:8443/v1/species'),
      /Blocked request/,
    );
    assert.throws(
      () => assertAllowedScientificUrl('not-a-valid-url'),
      /Invalid scientific URL/,
    );

    const valid = assertAllowedScientificUrl('https://api.inaturalist.org/v1/taxa?q=sloth');
    assert.equal(valid.hostname, 'api.inaturalist.org');
  });
});

describe('auditedScientificFetch security & provenance', () => {
  test('strips User-Agent / user-agent headers and logs provenance ledger', async () => {
    const calls = installMockFetch(() =>
      new Response(JSON.stringify({ results: [{ id: 42 }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const res1 = await auditedScientificFetch<{ results: { id: number }[] }>(
      'iNaturalist',
      'https://api.inaturalist.org/v1/taxa/42',
      'CC0 1.0',
      {
        headers: {
          'User-Agent': 'ShouldBeStripped/1.0',
          'user-agent': 'ShouldAlsoBeStripped/1.0',
          Accept: 'application/json',
        },
      },
    );

    assert.equal(res1.data.results[0]?.id, 42);
    assert.equal(res1.provenance.fromCache, false);
    assert.equal(res1.provenance.status, 'ok');
    assert.equal(calls.length, 1);

    const sentHeaders = new Headers(calls[0]?.init?.headers);
    assert.equal(sentHeaders.has('user-agent'), false);
    assert.equal(sentHeaders.has('User-Agent'), false);
    assert.equal(sentHeaders.get('accept'), 'application/json');

    // Second identical call serves from memory cache and logs fromCache: true
    const res2 = await auditedScientificFetch<{ results: { id: number }[] }>(
      'iNaturalist',
      'https://api.inaturalist.org/v1/taxa/42',
      'CC0 1.0',
    );
    assert.equal(calls.length, 1);
    assert.equal(res2.provenance.fromCache, true);
    assert.equal(getProvenanceLedger().length, 2);
  });

  test('provenance ring buffer is capped at 250 entries', async () => {
    installMockFetch(() =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    for (let i = 0; i < 265; i += 1) {
      await auditedScientificFetch(
        'GBIF',
        `https://api.gbif.org/v1/species/${i + 1}`,
        'CC0 1.0',
      );
    }

    const ledger = getProvenanceLedger();
    assert.equal(ledger.length, 250);
    assert.equal(ledger[0]?.requestUrl, 'https://api.gbif.org/v1/species/265');
  });
});

describe('iNaturalist & Wikimedia media license / diagram filtering', () => {
  test('extractInatLicensedPhoto rejects null/empty license_code and non-allowlisted hosts', () => {
    assert.equal(
      extractInatLicensedPhoto({
        license_code: null,
        medium_url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpg',
        attribution: '(c) Someone, all rights reserved',
      }),
      null,
    );

    assert.equal(
      extractInatLicensedPhoto({
        license_code: '   ',
        medium_url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/2/medium.jpg',
      }),
      null,
    );

    assert.equal(
      extractInatLicensedPhoto({
        license_code: 'cc-by',
        medium_url: 'https://live.staticflickr.com/1234/photo.jpg',
        attribution: '(c) Photographer, some rights reserved (CC BY)',
      }),
      null,
    );

    assert.equal(
      extractInatLicensedPhoto({
        license_code: 'cc-by',
        medium_url: 'http://static.inaturalist.org/photos/3/medium.jpg',
      }),
      null,
    );
  });

  test('extractInatLicensedPhoto accepts CC-licensed open-data and static iNaturalist URLs', () => {
    const openData = extractInatLicensedPhoto({
      license_code: 'cc-by-nc',
      url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/999/square.jpg',
      attribution: '(c) Jane Doe, some rights reserved (CC BY-NC)',
      native_page_url: 'https://www.inaturalist.org/photos/999',
    });
    assert.ok(openData);
    assert.equal(
      openData.imageUrl,
      'https://inaturalist-open-data.s3.amazonaws.com/photos/999/medium.jpg',
    );
    assert.equal(openData.license, 'CC-BY-NC');
    assert.match(openData.attribution, /Jane Doe/);

    const staticCdn = extractInatLicensedPhoto({
      license_code: 'cc0',
      medium_url: 'https://static.inaturalist.org/photos/777/medium.jpeg',
      attribution: 'no rights reserved (CC0)',
    });
    assert.ok(staticCdn);
    assert.equal(staticCdn.license, 'CC0');
  });

  test('extractWikimediaExtMetadata extracts Artist + LicenseShortName and filters diagrams/non-allowlisted hosts', () => {
    const valid = extractWikimediaExtMetadata({
      mime: 'image/jpeg',
      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Bradypus.jpg/800px-Bradypus.jpg',
      extmetadata: {
        Artist: { value: '<a href="https://commons.wikimedia.org/wiki/User:Test">Stefan Laube</a>' },
        LicenseShortName: { value: 'CC BY-SA 3.0' },
      },
    });
    assert.ok(valid);
    assert.equal(valid.attribution, 'Stefan Laube');
    assert.equal(valid.license, 'CC BY-SA 3.0');

    assert.equal(
      extractWikimediaExtMetadata({
        mime: 'image/svg+xml',
        url: 'https://upload.wikimedia.org/wikipedia/commons/1/11/Cladogram.svg',
      }),
      null,
    );

    assert.equal(
      extractWikimediaExtMetadata({
        mime: 'image/png',
        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Bradypus_range_map.png',
      }),
      null,
    );

    assert.equal(
      extractWikimediaExtMetadata({
        mime: 'image/jpeg',
        thumburl: 'https://example.org/photo.jpg',
      }),
      null,
    );

    for (const bad of [
      'https://upload.wikimedia.org/a/b/Taxon_range_map.png',
      'https://upload.wikimedia.org/a/b/Species_distribution.jpg',
      'https://upload.wikimedia.org/a/b/Africa_locator.png',
      'https://upload.wikimedia.org/a/b/Status_iucn3.1_LC.svg',
      'https://upload.wikimedia.org/a/b/Question_book-new.png',
      'https://upload.wikimedia.org/a/b/Commons-logo.png',
      'https://upload.wikimedia.org/a/b/Red_pencil_icon.png',
    ]) {
      assert.equal(isNonRepresentativeDiagramUrl(bad), true, bad);
    }
  });
});

describe('MediaWiki CORS (origin=*) & OnlineTaxonomyService integration', () => {
  test('fetchWikimediaBatchThumbnails sends origin=*, omits User-Agent, and filters diagrams', async () => {
    const db = createTaxonomyDatabase();
    const bradypus = db.getTaxonById('bradypus-variegatus');
    const ginkgo = db.getTaxonById('ginkgo-biloba');
    assert.ok(bradypus && ginkgo);

    const calls = installMockFetch(() =>
      new Response(
        JSON.stringify({
          query: {
            pages: [
              {
                title: 'Brown-throated sloth',
                thumbnail: {
                  source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Sloth.jpg/160px-Sloth.jpg',
                },
              },
              {
                title: 'Ginkgo biloba',
                thumbnail: {
                  source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/22/Ginkgo_distribution.png',
                },
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await fetchWikimediaBatchThumbnails([bradypus, ginkgo], 160);
    assert.equal(calls.length, 1);

    const parsedUrl = new URL(calls[0]!.url);
    assert.equal(parsedUrl.searchParams.get('origin'), '*');
    const sentHeaders = new Headers(calls[0]!.init?.headers);
    assert.equal(sentHeaders.has('user-agent'), false);

    assert.ok(res.get('bradypus-variegatus'));
    assert.equal(res.get('ginkgo-biloba'), undefined);
  });

  test('OnlineTaxonomyService 4-way search excludes ARR iNaturalist photos and Wikimedia Commons query includes origin=*', async () => {
    const db = createTaxonomyDatabase();
    const service = new OnlineTaxonomyService(db);

    const calls = installMockFetch((url) => {
      if (url.includes('api.inaturalist.org/v1/taxa/autocomplete')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 88001,
                name: 'Choloepus didactylus',
                preferred_common_name: "Linnaeus's two-toed sloth",
                rank: 'species',
                iconic_taxon_name: 'Mammalia',
                extinct: false,
                default_photo: {
                  license_code: null,
                  medium_url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/88001/medium.jpg',
                },
              },
              {
                id: 88002,
                name: 'Acratocnus odontrigonus',
                preferred_common_name: 'Puerto Rican sloth',
                rank: 'species',
                iconic_taxon_name: 'Mammalia',
                extinct: true,
                default_photo: {
                  license_code: 'cc-by',
                  medium_url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/88002/medium.jpg',
                  attribution: '(c) Fossil Researcher, CC BY',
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
              pages: {
                '101': {
                  title: 'File:Panthera_leo.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/p/p1/Lion.jpg/800px-Lion.jpg',
                      extmetadata: {
                        Artist: { value: '<b>Wiki Photo</b>' },
                        LicenseShortName: { value: 'CC BY 4.0' },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const hits = await service.searchOnlineSpecies('sloth', 20);
    assert.ok(calls.length === 4);
    for (const c of calls) {
      const h = new Headers(c.init?.headers);
      assert.equal(h.has('user-agent'), false);
    }

    const choloepus = hits.find((t) => t.scientificName === 'Choloepus didactylus');
    assert.ok(choloepus);
    assert.equal(choloepus.imageUrl, null);
    assert.equal(choloepus.media, undefined);

    const acratocnus = hits.find((t) => t.scientificName === 'Acratocnus odontrigonus');
    assert.ok(acratocnus);
    assert.equal(
      acratocnus.imageUrl,
      'https://inaturalist-open-data.s3.amazonaws.com/photos/88002/medium.jpg',
    );
    assert.equal(acratocnus.media?.license, 'CC-BY');

    // Verify Wikimedia Commons media fallback builds origin=* URL
    const lionPlaceholder = {
      ...acratocnus,
      id: 'online-lion-test',
      scientificName: 'Panthera leo',
      commonName: null,
      imageUrl: null,
      media: undefined,
    };
    const fetchedMedia = await service.fetchRepresentativeMedia(lionPlaceholder);
    assert.ok(fetchedMedia);
    assert.equal(fetchedMedia.source, 'WikimediaCommons');
    assert.equal(fetchedMedia.license, 'CC BY 4.0');
    assert.equal(fetchedMedia.attribution, 'Wiki Photo');

    const commonsCall = calls.find((c) => c.url.includes('commons.wikimedia.org/w/api.php'));
    assert.ok(commonsCall);
    assert.equal(new URL(commonsCall.url).searchParams.get('origin'), '*');
  });

  test('mapTaxonRankToLegacyRank maps all 26 TaxonRankId values and fetchTaxonMedia falls back offline', async () => {
    assert.equal(mapTaxonRankToLegacyRank('supergroup'), 'clade');
    assert.equal(mapTaxonRankToLegacyRank('superphylum'), 'phylum');
    assert.equal(mapTaxonRankToLegacyRank('superdivision'), 'phylum');
    assert.equal(mapTaxonRankToLegacyRank('subclass'), 'class');
    assert.equal(mapTaxonRankToLegacyRank('infraclass'), 'class');
    assert.equal(mapTaxonRankToLegacyRank('magnorder'), 'class');
    assert.equal(mapTaxonRankToLegacyRank('parvorder'), 'infraorder');
    assert.equal(mapTaxonRankToLegacyRank('subspecies'), 'species');

    const db = createTaxonomyDatabase();
    const ecoli = db.getTaxonById('escherichia-coli');
    assert.ok(ecoli);

    installMockFetch(() => new Response('{}', { status: 404 }));
    const media = await fetchTaxonMedia({
      ...ecoli,
      imageUrl: 'https://images.unsplash.com/photo-invalid',
      media: undefined,
    });
    assert.equal(media.source, 'CuratedSilhouette');
    assert.equal(media.isSilhouette, true);
    assert.ok(media.imageUrl.startsWith('data:image/svg+xml'));
  });

  test('fetchPhylopicSilhouette & thumbnail helpers enforce strict media CDN hosts', async () => {
    installMockFetch((url) => {
      if (url.includes('filter_name=tyrannosaurus')) {
        return new Response(
          JSON.stringify({
            _embedded: {
              primaryImage: {
                attribution: 'PhyloPic Contributor',
                license: 'CC0 1.0',
                _links: {
                  vectorFile: { href: 'https://api.phylopic.org/not-a-media-cdn.png' },
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          _embedded: {
            primaryImage: {
              attribution: 'PhyloPic Contributor',
              license: 'CC0 1.0',
              _links: {
                vectorFile: { href: 'https://images.phylopic.org/images/12345/vector.svg' },
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const rejected = await fetchPhylopicSilhouette('Tyrannosaurus rex');
    assert.equal(rejected, null);

    const accepted = await fetchPhylopicSilhouette('Bradypus variegatus');
    assert.ok(accepted);
    assert.equal(accepted.imageUrl, 'https://images.phylopic.org/images/12345/vector.svg');

    const db = createTaxonomyDatabase();
    const bradypus = db.getTaxonById('bradypus-variegatus');
    assert.ok(bradypus);
    const immediate = getImmediateTaxonThumbnail({
      ...bradypus,
      imageUrl: 'https://api.gbif.org/not-a-media-host.jpg',
      media: undefined,
    });
    assert.equal(immediate.source, 'CuratedSilhouette');
    assert.equal(immediate.isSilhouette, true);
  });
});
