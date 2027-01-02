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
  fetchGplatesPaleogeography,
  fetchGplatesReconstructedPoints,
  fetchMacrostratInterval,
  fetchPbdbHorizonLocalities,
  fetchPbdbPaleoLocalities,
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

describe('14-host scientific allowlist', () => {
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

  test('ALLOWED_SCIENTIFIC_MEDIA_HOSTS contains exact 5 media CDN hosts', () => {
    assert.deepEqual([...ALLOWED_SCIENTIFIC_MEDIA_HOSTS].sort(), [
      'images.phylopic.org',
      'inaturalist-open-data.s3.amazonaws.com',
      'static.inaturalist.org',
      'thumb.wikimedia.org',
      'upload.wikimedia.org',
    ]);
    assert.equal(ALLOWED_SCIENTIFIC_MEDIA_HOSTS.size, 5);
  });

  test('ALLOWED_SCIENTIFIC_HOSTS and SCIENTIFIC_HOST_ALLOWLIST match exact 14 hosts', () => {
    const expected14 = [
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
    ];
    assert.deepEqual([...ALLOWED_SCIENTIFIC_HOSTS].sort(), expected14);
    assert.equal(ALLOWED_SCIENTIFIC_HOSTS.size, 14);
    assert.equal(SCIENTIFIC_HOST_ALLOWLIST.apiHosts.size, 9);
    assert.equal(SCIENTIFIC_HOST_ALLOWLIST.mediaHosts.size, 5);
    assert.equal(SCIENTIFIC_HOST_ALLOWLIST.allAllowedHosts.size, 14);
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
  test('fetchWikimediaBatchThumbnails sends origin=*, pilicense=free, omits User-Agent, canonicalizes thumb.wikimedia.org to upload.wikimedia.org, and filters diagrams', async () => {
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
                  source: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/11/Sloth.jpg/500px-Sloth.jpg?utm_source=en.wikipedia.org',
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
    assert.equal(parsedUrl.searchParams.get('pilicense'), 'free');
    const sentHeaders = new Headers(calls[0]!.init?.headers);
    assert.equal(sentHeaders.has('user-agent'), false);

    assert.ok(res.get('bradypus-variegatus'));
    assert.equal(
      res.get('bradypus-variegatus')!.imageUrl,
      'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Sloth.jpg/500px-Sloth.jpg',
    );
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

describe('OnlineTaxonomyService 3-source extinction reconciliation & hygiene', () => {
  test('Homo sapiens stays a terminal leaf and Homo siblings filter junk while marking fossils extinct', async () => {
    const db = createTaxonomyDatabase();
    const service = new OnlineTaxonomyService(db);
    const homoSapiens = db.getTaxonById('homo-sapiens');
    assert.ok(homoSapiens);

    const COL_CONSTITUENT = '7ddf754f-d193-4cc9-b351-99906754a03b';
    const PBDB_CONSTITUENT = 'c33ce2f2-c3cc-43a5-a380-fe4526d63650';
    const ZOOBANK_CONSTITUENT = 'c8227bb4-4143-443f-8cb2-51f9576aff14';

    const calls = installMockFetch((url) => {
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });

      if (url.startsWith('https://api.inaturalist.org/v1/taxa?q=Homo%20sapiens')) {
        return json({ results: [{ id: 43584, name: 'Homo sapiens', rank: 'species', parent_id: 43583 }] });
      }
      if (url === 'https://api.inaturalist.org/v1/taxa/43584') {
        return json({ results: [{ id: 43584, name: 'Homo sapiens', rank: 'species', parent_id: 43583, extinct: false }] });
      }
      if (url.startsWith('https://api.inaturalist.org/v1/taxa?q=Homo&')) {
        return json({ results: [{ id: 43583, name: 'Homo', rank: 'genus' }] });
      }
      if (url === 'https://api.inaturalist.org/v1/taxa/43583') {
        return json({
          results: [
            {
              id: 43583,
              name: 'Homo',
              rank: 'genus',
              children: [{ id: 43584, name: 'Homo sapiens', rank: 'species', extinct: false }],
            },
          ],
        });
      }
      if (url.startsWith('https://api.gbif.org/v1/species/match?name=Homo%20sapiens')) {
        return json({ usageKey: 2436436, genusKey: 2436435 });
      }
      if (url === 'https://api.gbif.org/v1/species/2436436') {
        return json({ key: 2436436, canonicalName: 'Homo sapiens', rank: 'SPECIES', parentKey: 2436435, parent: 'Homo' });
      }
      if (url.startsWith('https://api.gbif.org/v1/species/match?name=Homo')) {
        return json({ usageKey: 2436435 });
      }
      if (url === 'https://api.gbif.org/v1/species/2436435') {
        return json({ key: 2436435, canonicalName: 'Homo', rank: 'GENUS' });
      }
      if (url.includes('/v1/species/search') && url.includes('higherTaxonKey=2436435')) {
        return json({
          results: [
            { key: 2436436, parentKey: 2436435, canonicalName: 'Homo sapiens', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: false, constituentKey: COL_CONSTITUENT },
            { key: 4827564, parentKey: 2436435, canonicalName: 'Homo erectus', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: true, constituentKey: COL_CONSTITUENT },
            { key: 4827554, parentKey: 2436435, canonicalName: 'Homo habilis', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: true, constituentKey: COL_CONSTITUENT },
            { key: 4827622, parentKey: 2436435, canonicalName: 'Homo georgicus', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: true, constituentKey: PBDB_CONSTITUENT },
            { key: 4827560, parentKey: 2436435, canonicalName: 'Homo cepranensis', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: undefined, constituentKey: ZOOBANK_CONSTITUENT },
            { key: 11217398, parentKey: 2436435, canonicalName: 'Homo afer', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: false, constituentKey: PBDB_CONSTITUENT },
            { key: 11193614, parentKey: 2436435, canonicalName: 'Homo europaeus', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: false, constituentKey: PBDB_CONSTITUENT },
            { key: 9132393, parentKey: 2436435, canonicalName: 'Homo stultae', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: undefined, constituentKey: ZOOBANK_CONSTITUENT },
            { key: 4827695, parentKey: 2436435, canonicalName: 'Kenyanthropus platyops', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: true, constituentKey: PBDB_CONSTITUENT },
          ],
        });
      }
      if (url.includes('paleobiodb.org/data1.2/taxa/list.json') && url.includes('name=Homo&')) {
        return json({
          records: [
            { taxon_no: 83088, taxon_name: 'Homo helmei', taxon_rank: 'species', is_extant: 'extinct' },
            { taxon_no: 83089, taxon_name: 'Homo georgicus', taxon_rank: 'species', is_extant: 'extinct', firstapp_max_ma: 2.58, lastapp_min_ma: 0.774 },
            { taxon_no: 83090, taxon_name: 'Homo erectus', taxon_rank: 'species', is_extant: 'extinct', firstapp_max_ma: 5.333, lastapp_min_ma: 0.0117 },
          ],
        });
      }
      return json({ results: [] });
    });

    const result = await service.resolveTaxonDetails(homoSapiens);
    assert.deepEqual(result.resolvedTaxon.childrenIds, []);

    // Terminal species must NOT query online descendants for Homo sapiens
    assert.equal(
      calls.some((c) => c.url.includes('higherTaxonKey=2436436') || c.url.includes('/2436436/children')),
      false,
    );
    assert.equal(
      calls.some((c) => c.url.includes('paleobiodb.org') && c.url.includes('Homo%20sapiens')),
      false,
    );
    // Siblings MUST use GBIF /v1/species/search instead of bare /children
    assert.equal(
      calls.some((c) => c.url.includes('/v1/species/search') && c.url.includes('higherTaxonKey=2436435')),
      true,
    );
    assert.equal(
      calls.some((c) => c.url.includes('/v1/species/2436435/children')),
      false,
    );

    const siblings = db.getSisterTaxa('homo-sapiens');
    const siblingNames = siblings.map((s) => s.scientificName);

    assert.equal(siblingNames.includes('Homo afer'), false);
    assert.equal(siblingNames.includes('Homo europaeus'), false);
    assert.equal(siblingNames.includes('Homo stultae'), false);
    assert.equal(siblingNames.includes('Kenyanthropus platyops'), false);

    assert.equal(siblingNames.includes('Homo erectus'), true);
    assert.equal(siblingNames.includes('Homo habilis'), true);
    assert.equal(siblingNames.includes('Homo georgicus'), true);
    assert.equal(siblingNames.includes('Homo cepranensis'), true);
    assert.equal(siblingNames.includes('Homo helmei'), true);

    for (const sib of siblings) {
      assert.equal(sib.isExtinct, true, `Expected ${sib.scientificName} to be extinct`);
    }

    const georgicus = siblings.find((s) => s.scientificName === 'Homo georgicus');
    assert.ok(georgicus?.temporalRange.includes('2.58'));
  });

  test('cross-genus constituent gating filters ZooBank junk, hybrids, and nomen dubium while keeping PBDB fossils extinct', async () => {
    const db = createTaxonomyDatabase();
    const service = new OnlineTaxonomyService(db);

    const felisGenus = {
      ...db.getTaxonById('homo')!,
      id: 'online-2435022',
      scientificName: 'Felis',
      commonName: 'Small Cats',
      rank: 'genus' as const,
      isExtinct: false,
      temporalRange: 'Pliocene – Present',
      synapomorphy: 'Retractile claws and specialized carnassials',
      description: 'Genus of small and medium-sized extant cats.',
      parentId: 'carnivora',
      childrenIds: [],
      ancestorPathIds: ['luca', 'carnivora', 'online-2435022'],
    };

    const COL_CONSTITUENT = '7ddf754f-d193-4cc9-b351-99906754a03b';
    const ZOOBANK_CONSTITUENT = 'c8227bb4-4143-443f-8cb2-51f9576aff14';

    installMockFetch((url) => {
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });

      if (url.startsWith('https://api.inaturalist.org/v1/taxa?q=Felis')) {
        return json({ results: [{ id: 41944, name: 'Felis', rank: 'genus' }] });
      }
      if (url === 'https://api.inaturalist.org/v1/taxa/41944') {
        return json({ results: [{ id: 41944, name: 'Felis', rank: 'genus', extinct: false }] });
      }
      if (url.startsWith('https://api.inaturalist.org/v1/taxa?parent_id=41944')) {
        return json({
          results: [
            { id: 118552, name: 'Felis catus', preferred_common_name: 'domestic cat', rank: 'species', extinct: false },
            { id: 999999, name: 'Felis catus × silvestris', rank: 'species', extinct: false },
          ],
        });
      }
      if (url === 'https://api.gbif.org/v1/species/2435022') {
        return json({ key: 2435022, canonicalName: 'Felis', rank: 'GENUS' });
      }
      if (url.includes('/v1/species/search') && url.includes('higherTaxonKey=2435022')) {
        return json({
          results: [
            { key: 2435035, parentKey: 2435022, canonicalName: 'Felis catus', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: false, constituentKey: COL_CONSTITUENT },
            { key: 2435029, parentKey: 2435022, canonicalName: 'Felis margarita', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: false, constituentKey: COL_CONSTITUENT },
            { key: 9000001, parentKey: 2435022, canonicalName: 'Felis jaguar', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: undefined, constituentKey: ZOOBANK_CONSTITUENT },
            { key: 9000002, parentKey: 2435022, canonicalName: 'Felis spec', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: undefined, constituentKey: ZOOBANK_CONSTITUENT },
            { key: 4970001, parentKey: 2435022, canonicalName: 'Felis rexroadensis', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: undefined, constituentKey: ZOOBANK_CONSTITUENT },
            { key: 4970002, parentKey: 2435022, canonicalName: 'Felis dubia', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', extinct: undefined, constituentKey: ZOOBANK_CONSTITUENT },
          ],
        });
      }
      if (url.includes('paleobiodb.org/data1.2/taxa/list.json') && url.includes('name=Felis&')) {
        return json({
          records: [
            { taxon_no: 46527, taxon_name: 'Felis rexroadensis', taxon_rank: 'species', firstapp_max_ma: 9.4, lastapp_min_ma: 1.4 },
            { taxon_no: 46528, taxon_name: 'Felis lunensis', taxon_rank: 'species', is_extant: 'extinct', firstapp_max_ma: 3.55, lastapp_min_ma: 0.774 },
            { taxon_no: 46529, taxon_name: 'Felis dubia', taxon_rank: 'species', difference: 'nomen dubium', firstapp_max_ma: 5, lastapp_min_ma: 2 },
          ],
        });
      }
      return json({ results: [] });
    });

    await service.resolveTaxonDetails(felisGenus);
    const children = db.getChildren('online-2435022');
    const byName = new Map(children.map((c) => [c.scientificName, c]));

    // Extant COL / iNat species preserved
    assert.equal(byName.get('Felis catus')?.isExtinct, false);
    assert.equal(byName.get('Felis margarita')?.isExtinct, false);

    // Hybrids, ZooBank junk, placeholders, and nomen dubium excluded
    assert.equal(byName.has('Felis catus × silvestris'), false);
    assert.equal(byName.has('Felis jaguar'), false);
    assert.equal(byName.has('Felis spec'), false);
    assert.equal(byName.has('Felis dubia'), false);

    // PBDB fossil species included and marked extinct with formatted Ma range
    const rex = byName.get('Felis rexroadensis');
    assert.ok(rex);
    assert.equal(rex.isExtinct, true);
    assert.equal(rex.temporalRange, '~9.4 – 1.4 Ma');

    const lunensis = byName.get('Felis lunensis');
    assert.ok(lunensis);
    assert.equal(lunensis.isExtinct, true);
    assert.equal(lunensis.temporalRange, '~3.55 – 0.774 Ma');
  });

  test('OnlineTaxonomyService does not assign Wikipedia description blurb to commonName while preserving extinction inference', async () => {
    const db = createTaxonomyDatabase();
    const service = new OnlineTaxonomyService(db);

    const pachyTaxon = {
      id: 'online-pachy-test',
      scientificName: 'Pachycephalosaurus',
      commonName: null,
      domain: 'ANIMAL' as const,
      rank: 'genus' as const,
      isExtinct: false,
      extinctionTime: null,
      temporalRange: 'Late Cretaceous',
      geologicalPeriod: 'Cretaceous',
      synapomorphy: 'Thickened skull dome',
      description: 'Online biodiversity record.',
      habitat: 'Global',
      dietOrMetabolism: 'Herbivore',
      imageUrl: null,
      parentId: 'dinosauria',
      childrenIds: [],
      ancestorPathIds: ['luca', 'dinosauria', 'online-pachy-test'],
      fossilOrDiscoveryLocation: null,
    };

    installMockFetch((url) => {
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      if (url.includes('en.wikipedia.org/api/rest_v1/page/summary/Pachycephalosaurus')) {
        return json({
          title: 'Pachycephalosaurus',
          description: 'extinct genus of pachycephalosaurid dinosaurs',
          extract: 'Pachycephalosaurus is a genus of pachycephalosaurid ornithischian dinosaur.',
        });
      }
      return json({ results: [], records: [] });
    });

    const result = await service.resolveTaxonDetails(pachyTaxon);
    assert.equal(result.resolvedTaxon.commonName, null);
    assert.equal(result.resolvedTaxon.isExtinct, true);
  });

  test('OnlineTaxonomyService batch-enriches PBDB daughter nodes via MediaWiki extracts, redirects, and stratigraphy', async () => {
    const db = createTaxonomyDatabase();
    const service = new OnlineTaxonomyService(db);

    const amniotaLike = {
      id: 'online-amniota-test',
      scientificName: 'AmniotaTest',
      commonName: null,
      domain: 'ANIMAL' as const,
      rank: 'clade' as const,
      isExtinct: false,
      extinctionTime: null,
      temporalRange: 'Carboniferous – Present',
      geologicalPeriod: 'Carboniferous',
      synapomorphy: 'Amniotic egg',
      description: 'Test amniote clade.',
      habitat: 'Terrestrial',
      dietOrMetabolism: 'Varied',
      imageUrl: null,
      parentId: 'tetrapoda',
      childrenIds: [],
      ancestorPathIds: ['luca', 'tetrapoda', 'online-amniota-test'],
      fossilOrDiscoveryLocation: null,
    };

    installMockFetch((url) => {
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      if (url.includes('paleobiodb.org/data1.2/taxa/list.json') && url.includes('AmniotaTest')) {
        return json({
          records: [
            {
              taxon_no: 37220,
              taxon_name: 'Gnorhimosuchus',
              taxon_rank: 'genus',
              is_extant: 'extinct',
              n_occs: 1,
              firstapp_max_ma: 277.3,
              lastapp_min_ma: 274.4,
              early_interval: 'Kungurian',
            },
            {
              taxon_no: 37221,
              taxon_name: 'Mesosauria',
              taxon_rank: 'suborder',
              is_extant: 'extinct',
              n_occs: 42,
              firstapp_max_ma: 283.3,
              lastapp_min_ma: 274.4,
              early_interval: 'Artinskian',
              late_interval: 'Kungurian',
            },
          ],
        });
      }
      if (url.includes('en.wikipedia.org/w/api.php') && url.includes('exintro=1')) {
        return json({
          query: {
            redirects: [{ from: 'Mesosauria', to: 'Mesosaurus' }],
            pages: [
              { title: 'Gnorhimosuchus', missing: true },
              {
                title: 'Mesosaurus',
                description: 'Extinct genus of reptile',
                extract:
                  'Mesosaurus is an extinct genus of marine reptile from the late Early Permian.',
                thumbnail: {
                  source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Mesosaurus.jpg/500px-Mesosaurus.jpg',
                },
              },
            ],
          },
        });
      }
      return json({ results: [], records: [] });
    });

    await service.resolveTaxonDetails(amniotaLike);
    const children = db.getChildren('online-amniota-test');
    const byName = new Map(children.map((c) => [c.scientificName, c]));

    const mesosauria = byName.get('Mesosauria');
    assert.ok(mesosauria);
    assert.equal(mesosauria.commonName, null);
    assert.ok(mesosauria.description.includes('marine reptile'));
    assert.ok(mesosauria.imageUrl?.includes('upload.wikimedia.org'));

    const gnorhimo = byName.get('Gnorhimosuchus');
    assert.ok(gnorhimo);
    assert.equal(gnorhimo.geologicalPeriod, 'Permian (Kungurian)');
    assert.ok(gnorhimo.description.includes('Permian (Kungurian)'));
    assert.ok(gnorhimo.description.includes('277.3 – 274.4 Ma'));
    assert.ok(gnorhimo.description.includes('1 PBDB occurrence'));
  });

  test('OnlineTaxonomyService populates enrichment on curated seed taxa without clobbering seed prose', async () => {
    const db = createTaxonomyDatabase();
    const service = new OnlineTaxonomyService(db);
    const seedTherapsida = db.getTaxonById('therapsida');
    assert.ok(seedTherapsida);

    installMockFetch((url) => {
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      if (url.startsWith('https://api.inaturalist.org/v1/taxa?q=Therapsida')) {
        return json({ results: [{ id: 123456, name: 'Therapsida', rank: 'order' }] });
      }
      if (url === 'https://api.inaturalist.org/v1/taxa/123456') {
        return json({
          results: [
            {
              id: 123456,
              name: 'Therapsida',
              rank: 'order',
              observations_count: 987654,
            },
          ],
        });
      }
      if (url.startsWith('https://api.gbif.org/v1/species/match?name=Therapsida')) {
        return json({ usageKey: 7654321 });
      }
      if (url === 'https://api.gbif.org/v1/species/7654321') {
        return json({
          key: 7654321,
          canonicalName: 'Therapsida',
          rank: 'ORDER',
          numDescendants: 6500,
          habitats: ['TERRESTRIAL'],
          threatStatuses: ['LC'],
        });
      }
      if (url.includes('en.wikipedia.org/api/rest_v1/page/summary/Therapsida')) {
        return json({
          title: 'Therapsida',
          description: 'Major group of eupelycosaurian synapsids',
          extract:
            'Therapsida is a major group of eupelycosaurian synapsids that includes mammals and their ancestors.',
          content_urls: {
            desktop: { page: 'https://en.wikipedia.org/wiki/Therapsida' },
          },
        });
      }
      if (url.includes('paleobiodb.org/data1.2/taxa/list.json') && url.includes('name=Synapsida')) {
        return json({
          records: [
            {
              taxon_no: 38939,
              taxon_name: 'Therapsida',
              taxon_rank: 'order',
              is_extant: 'extant',
              n_occs: 4210,
              early_interval: 'Roadian',
              late_interval: 'Holocene',
            },
          ],
        });
      }
      if (url.includes('paleobiodb.org/data1.2/taxa/list.json') && url.includes('name=Therapsida')) {
        return json({
          records: [
            { taxon_no: 38940, taxon_name: 'Dinocephalia', taxon_rank: 'suborder', is_extant: 'extinct' },
            { taxon_no: 38941, taxon_name: 'Anomodontia', taxon_rank: 'suborder', is_extant: 'extinct' },
          ],
        });
      }
      return json({ results: [], records: [] });
    });

    const result = await service.resolveTaxonDetails(seedTherapsida);
    const resolved = result.resolvedTaxon;
    assert.equal(resolved.description, seedTherapsida.description);
    assert.equal(resolved.pbdbTaxonNo, 38939);
    assert.ok(resolved.enrichment?.wikiExtract?.includes('eupelycosaurian synapsids'));
    assert.equal(resolved.enrichment?.wikipediaUrl, 'https://en.wikipedia.org/wiki/Therapsida');
    assert.equal(resolved.enrichment?.inatObservationCount, 987654);
    assert.equal(resolved.enrichment?.gbifDescendantCount, 6500);
    assert.equal(resolved.enrichment?.pbdbOccurrenceCount, 4210);
    assert.equal(resolved.enrichment?.pbdbChildTaxaCount, 2);
    assert.equal(resolved.enrichment?.pbdbEarlyInterval, 'Roadian');
    assert.equal(resolved.enrichment?.pbdbLateInterval, 'Holocene');
  });
});

describe('GPlates full-feature reconstruction, PBDB horizon & Macrostrat intervals', () => {
  test('fetchGplatesPaleogeography processes >400 features without truncating at 350 and splits dateline crossings', async () => {
    const features = Array.from({ length: 410 }, (_, idx) => {
      const lng = -150 + (idx % 30) * 9;
      const lat = -40 + Math.floor(idx / 30) * 5;
      return {
        geometry: {
          type: 'Polygon',
          coordinates: [[[lng, lat], [lng + 4, lat], [lng + 4, lat + 3], [lng, lat + 3], [lng, lat]]],
        },
      };
    });
    // Add an antimeridian-crossing equatorial polygon (must split cleanly into filled landPolygonPaths)
    features.push({
      geometry: {
        type: 'Polygon',
        coordinates: [[[175, 0], [-175, 0], [-175, 5], [175, 5], [175, 0]]],
      },
    });
    // Add a true circum-polar cap polygon encircling the South Pole across the dateline (must stitch cleanly to pole y=360)
    features.push({
      geometry: {
        type: 'Polygon',
        coordinates: [[[170, -72], [-170, -72], [-90, -76], [0, -75], [90, -74], [170, -72]]],
      },
    });

    const calls = installMockFetch(() =>
      new Response(JSON.stringify({ features }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await fetchGplatesPaleogeography(67);
    assert.equal(result.ageMa, 67);
    assert.equal(calls.length, 1);
    assert.ok(calls[0]!.url.includes('https://gws.gplates.org/reconstruct/coastlines/?time=67&model=MERDITH2021'));
    assert.ok(result.landPolygonPaths.length >= 412, `Expected >=412 filled land polygons including split dateline polygon, got ${result.landPolygonPaths.length}`);
    assert.equal(result.coastlinePaths.length, 0, 'Closed polygons crossing dateline should stay filled via buildProjectedLandPaths');
    assert.ok(
      result.landPolygonPaths.some((p) => p.includes(',360')),
      'Expected polar cap ring to stitch to south pole y=360',
    );
  });

  test('fetchPbdbHorizonLocalities and fetchMacrostratInterval cache deterministically and log provenance', async () => {
    const calls = installMockFetch((url) => {
      if (url.includes('paleobiodb.org')) {
        return new Response(
          JSON.stringify({
            records: [
              {
                occurrence_no: 99123,
                accepted_name: 'Triceratops horridus',
                lat: 47.0,
                lng: -106.0,
                paleolat: 52.0,
                paleolng: -84.0,
                max_ma: 68,
                min_ma: 66,
                formation: 'Hell Creek Formation',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          success: {
            data: [
              { name: 'Cretaceous', int_type: 'period', color: '#7FC64E', b_age: 145, t_age: 66 },
              { name: 'Maastrichtian', int_type: 'age', color: '#F2FA8C', b_age: 72.1, t_age: 66 },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const horizon1 = await fetchPbdbHorizonLocalities(67);
    const horizon2 = await fetchPbdbHorizonLocalities(68); // same 65–70 Ma bucket
    assert.equal(horizon1.length, 1);
    assert.equal(horizon1[0]!.taxonName, 'Triceratops horridus');
    assert.equal(horizon2.length, 1);

    const interval = await fetchMacrostratInterval(67.2);
    assert.ok(interval);
    assert.equal(interval.name, 'Maastrichtian');
    assert.equal(interval.color, '#F2FA8C');

    // Only 2 network fetches total (PBDB bucket hit cache on second call)
    assert.equal(calls.length, 2);
    const ledger = getProvenanceLedger();
    assert.ok(ledger.some((e) => e.sourceApi === 'PBDB' && e.fromCache));
    assert.ok(ledger.some((e) => e.sourceApi === 'Macrostrat' && e.status === 'ok'));
  });

  test('fetchPbdbPaleoLocalities clamps coarse epoch bins to taxon stratigraphy and drops non-overlapping records', async () => {
    installMockFetch(() =>
      new Response(
        JSON.stringify({
          records: [
            {
              occurrence_no: 1,
              accepted_name: 'Homo sapiens',
              lat: -0.8,
              lng: 29.6,
              paleolat: -0.8,
              paleolng: 29.6,
              max_ma: 5.333,
              min_ma: 0,
              early_interval: 'Pliocene',
            },
            {
              occurrence_no: 2,
              accepted_name: 'Homo sapiens',
              lat: -0.8,
              lng: 29.6,
              paleolat: -0.8,
              paleolng: 29.6,
              max_ma: 2.58,
              min_ma: 0.0117,
              early_interval: 'Pleistocene',
            },
            {
              occurrence_no: 3,
              accepted_name: 'Homo sapiens',
              lat: 10,
              lng: 40,
              paleolat: 10,
              paleolng: 40,
              max_ma: 4.5,
              min_ma: 3.0,
              early_interval: 'Pliocene',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const results = await fetchPbdbPaleoLocalities('Homo sapiens', undefined, {
      earlyAgeMa: 0.315,
      lateAgeMa: 0,
      allowGenusFallback: false,
    });

    assert.equal(results.length, 2, 'Should drop non-overlapping 4.5–3.0 Ma record');
    for (const loc of results) {
      assert.ok(loc.ageMa <= 0.315, `Expected clamped age <= 0.315 Ma, got ${loc.ageMa} Ma`);
    }
  });

  test('fetchPbdbHorizonLocalities falls back to identified_name and drops nameless PBDB records', async () => {
    installMockFetch(() =>
      new Response(
        JSON.stringify({
          records: [
            {
              occurrence_no: 101,
              identified_name: 'Mammuthus cf. columbi',
              lat: 34.1,
              lng: -118.4,
              paleolat: 34.1,
              paleolng: -118.4,
              max_ma: 0.3,
              min_ma: 0.2,
              early_interval: 'Late Pleistocene',
            },
            {
              occurrence_no: 102,
              lat: 10.0,
              lng: 20.0,
              paleolat: 10.0,
              paleolng: 20.0,
              max_ma: 0.5,
              min_ma: 0.1,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const results = await fetchPbdbHorizonLocalities(0.25);
    assert.equal(results.length, 1, 'Nameless PBDB record must be dropped');
    assert.equal(results[0]!.taxonName, 'Mammuthus cf. columbi');
    assert.equal(results[0]!.ageMa, 0.25);
  });

  test('fetchPbdbHorizonLocalities clamps wide overlapping intervals to the queried bucket and drops non-overlapping outliers', async () => {
    installMockFetch(() =>
      new Response(
        JSON.stringify({
          records: [
            {
              occurrence_no: 201,
              accepted_name: 'Equus ferus',
              lat: 40.0,
              lng: -100.0,
              paleolat: 40.0,
              paleolng: -100.0,
              max_ma: 5.333,
              min_ma: 0,
              early_interval: 'Pliocene',
            },
            {
              occurrence_no: 202,
              accepted_name: 'Hipparion primigenium',
              lat: 45.0,
              lng: 15.0,
              paleolat: 45.0,
              paleolng: 15.0,
              max_ma: 12.0,
              min_ma: 5.0,
              early_interval: 'Miocene',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const results = await fetchPbdbHorizonLocalities(0.25);
    assert.equal(results.length, 1, 'Non-overlapping 12–5 Ma outlier must be dropped');
    assert.equal(results[0]!.taxonName, 'Equus ferus');
    assert.equal(results[0]!.ageMa, 0.5, 'Wide 5.333–0 Ma bin must clamp to 0–1 Ma bucket midpoint (0.5 Ma)');
  });
});

describe('GPlates dateline polygon stitching & point reconstruction', () => {
  test('fetchGplatesPaleogeography keeps non-polar dateline-crossing polygons filled in landPolygons', async () => {
    installMockFetch(() =>
      new Response(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [170, 20],
                    [-170, 20],
                    [-170, 40],
                    [170, 40],
                    [170, 20],
                  ],
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await fetchGplatesPaleogeography(66);
    assert.ok(res.landPolygons.length >= 2, 'Expected split filled polygons across ±180°');
    assert.equal(res.landPolygons.length, res.landPolygonPaths.length);
    assert.equal(res.coastlinePaths.length, 0, 'Closed polygons must not drop into hollow coastline strokes');
    assert.ok(res.landPolygons.every((p) => p.d.endsWith('Z') && Number.isFinite(p.absLat)));
  });

  test('fetchGplatesReconstructedPoints shortcuts at 0 Ma and handles null points in batches', async () => {
    const calls = installMockFetch(() =>
      new Response(
        JSON.stringify({
          type: 'MultiPoint',
          coordinates: [[-67.67, 54.38], null],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const atModern = await fetchGplatesReconstructedPoints([[-106.9, 47.5]], 0);
    assert.equal(calls.length, 0, '0 Ma must not trigger network fetch');
    assert.deepEqual(atModern.get('-106.9,47.5'), [-106.9, 47.5]);

    const at66 = await fetchGplatesReconstructedPoints(
      [
        [-106.9, 47.5],
        [174.0, -40.7],
        [-106.9, 47.5], // duplicate should dedupe
      ],
      66,
    );
    assert.equal(calls.length, 1);
    assert.ok(calls[0]!.url.includes('https://gws.gplates.org/reconstruct/reconstruct_points/?'));
    assert.ok(calls[0]!.url.includes('model=MERDITH2021'));
    assert.ok(calls[0]!.url.includes('return_null_points'));
    assert.deepEqual(at66.get('-106.9,47.5'), [-67.67, 54.38]);
    assert.equal(at66.get('174,-40.7'), null);
  });

  test('fetchPbdbPaleoLocalities parses string-typed modern lat/lng from PBDB v1.2 JSON', async () => {
    installMockFetch(() =>
      new Response(
        JSON.stringify({
          records: [
            {
              occurrence_no: '139292',
              accepted_name: 'Tyrannosaurus rex',
              lat: '51.906399',
              lng: '-113.028900',
              paleolat: 64.06,
              paleolng: -68.22,
              max_ma: 70.6,
              min_ma: 66.0,
              formation: 'Scollard',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const results = await fetchPbdbPaleoLocalities('Tyrannosaurus rex');
    assert.equal(results.length, 1);
    assert.equal(results[0]!.modernLat, 51.906399);
    assert.equal(results[0]!.modernLng, -113.0289);
    assert.equal(results[0]!.paleoLat, 64.06);
    assert.equal(results[0]!.paleoLng, -68.22);
  });
});
