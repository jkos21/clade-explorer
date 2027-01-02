import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { resolve } from 'node:path';
import { describe, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SEED_PALEO_LOCALITIES } from '../src/data/canonicalSplits.ts';
import { EVOLUTIONARY_LEAPS, WHOS_CLOSER_CHALLENGES } from '../src/data/discoveryContent.ts';
import { SEED_TAXA_BY_ID } from '../src/data/seedTaxa/index.ts';
import { taxonomyDatabase } from '../src/domain/taxonomyDatabase.ts';
import { ALLOWED_SCIENTIFIC_HOSTS } from '../src/services/scientificApiClient.ts';

/**
 * In-process ESM loader for `.tsx` (via Vite Oxc) and `.css` stubs so `tests/reactRender.test.ts`
 * executes directly under Node 22+ `--experimental-strip-types` without altering production files.
 */
const viteModuleUrl = import.meta.resolve('vite');
const loaderSource = `
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transformWithOxc } from ${JSON.stringify(viteModuleUrl)};

export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith('.css')) {
    return { shortCircuit: true, url: 'data:text/javascript,export default {};' };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  const cleanUrl = url.split('?')[0];
  if (cleanUrl.endsWith('.tsx')) {
    const filePath = fileURLToPath(cleanUrl);
    const source = readFileSync(filePath, 'utf8');
    const transformed = await transformWithOxc(source, filePath, {
      lang: 'tsx',
      jsx: { runtime: 'automatic' },
    });
    return { shortCircuit: true, format: 'module', source: transformed.code };
  }
  return nextLoad(url, context);
}
`;

register(`data:text/javascript;base64,${Buffer.from(loaderSource, 'utf8').toString('base64')}`);

const [
  { BottomModeDock },
  { ExploreStage },
  { SpeciesSpotlightCard },
  { SpatialCrossroadsView },
  { SearchOverlaySheet },
  { FieldGuideScreen },
  { MrcaCompareModal },
  { WhosCloserGameScreen },
  { AboutProvenanceSheet },
  { LineageCladogramSheet },
  { PaleoMapSheet },
  { AppErrorBoundary },
  { TaxonImageLightboxDialog },
] = await Promise.all([
  import('../src/components/shell/BottomModeDock.tsx'),
  import('../src/components/explore/ExploreStage.tsx'),
  import('../src/components/explore/SpeciesSpotlightCard.tsx'),
  import('../src/components/explore/SpatialCrossroadsView.tsx'),
  import('../src/components/modals/SearchOverlaySheet.tsx'),
  import('../src/components/fieldguide/FieldGuideScreen.tsx'),
  import('../src/components/modals/MrcaCompareModal.tsx'),
  import('../src/components/game/WhosCloserGameScreen.tsx'),
  import('../src/components/sheets/AboutProvenanceSheet.tsx'),
  import('../src/components/sheets/LineageCladogramSheet.tsx'),
  import('../src/components/sheets/PaleoMapSheet.tsx'),
  import('../src/components/common/AppErrorBoundary.tsx'),
  import('../src/components/modals/TaxonImageLightboxDialog.tsx'),
]);

const noop = (): void => {};

describe('Parity Invariant #8: navigationModesAndCrossroadsOrder', () => {
  test('BottomModeDock renders modes in exact order [explore, journeys, game, field-guide]', () => {
    const html = renderToStaticMarkup(
      createElement(BottomModeDock, {
        activeMode: 'explore',
        discoveredCount: 8,
        streakCount: 3,
        journeyCount: 6,
        onModeSelected: noop,
        onOpenAboutSheet: noop,
      }),
    );

    const renderedModes = [...html.matchAll(/data-mode="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(renderedModes, ['explore', 'journeys', 'game', 'field-guide']);
    assert.ok(html.includes('🔥3'));
    assert.ok(html.includes('>6<'));
    assert.ok(html.includes('>8<'));
  });

  test('SpatialCrossroadsView renders sections in exact order [ancestor, descendants, sisters, timeline]', () => {
    const dinosauria = SEED_TAXA_BY_ID['dinosauria']!;
    const html = renderToStaticMarkup(
      createElement(SpatialCrossroadsView, {
        selectedTaxon: dinosauria,
        parentTaxon: taxonomyDatabase.getParentTaxon('dinosauria'),
        directChildren: taxonomyDatabase.getChildren('dinosauria'),
        sisterTaxa: taxonomyDatabase.getSisterTaxa('dinosauria'),
        ancestrySteps: taxonomyDatabase.getAncestryToLuca('dinosauria'),
        isLoadingDetails: false,
        onSelectTaxon: noop,
        onOpenLineageSheet: noop,
        onOpenCompareWith: noop,
      }),
    );

    const sections = [...html.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(sections, ['ancestor', 'descendants', 'sisters', 'timeline']);
  });
});

describe('Parity Invariant #15: uiViewsAlwaysRenderExtinctionBadge', () => {
  test('1. SpeciesSpotlightCard renders Alive (Extant) and Extinct badges + attribution', () => {
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const sloth = SEED_TAXA_BY_ID['bradypus-variegatus']!;

    const humanHtml = renderToStaticMarkup(
      createElement(SpeciesSpotlightCard, {
        taxon: human,
        stepCountToLuca: taxonomyDatabase.getAncestryToLuca(human.id).length - 1,
        isBookmarked: true,
        isLoadingDetails: false,
        canNavigateBack: false,
        navigationHistory: [human],
        onNavigateBack: noop,
        onSelectFromHistory: noop,
        onToggleBookmark: noop,
        onOpenSearchSheet: noop,
        onOpenCompareModal: noop,
        onOpenLineageSheet: noop,
        onOpenPaleoMapSheet: noop,
        onOpenAboutSheet: noop,
        onSelectRandomTaxon: noop,
      }),
    );
    assert.ok(humanHtml.includes('Alive (Extant)'));

    const trexHtml = renderToStaticMarkup(
      createElement(SpeciesSpotlightCard, {
        taxon: trex,
        stepCountToLuca: taxonomyDatabase.getAncestryToLuca(trex.id).length - 1,
        isBookmarked: false,
        isLoadingDetails: false,
        canNavigateBack: true,
        navigationHistory: [human, trex],
        onNavigateBack: noop,
        onSelectFromHistory: noop,
        onToggleBookmark: noop,
        onOpenSearchSheet: noop,
        onOpenCompareModal: noop,
        onOpenLineageSheet: noop,
        onSelectRandomTaxon: noop,
      }),
    );
    assert.ok(trexHtml.includes('Extinct'));

    // Pre-seeded Wikimedia media renders visible attribution caption
    const slothHtml = renderToStaticMarkup(
      createElement(SpeciesSpotlightCard, {
        taxon: sloth,
        stepCountToLuca: 10,
        isBookmarked: false,
        isLoadingDetails: false,
        canNavigateBack: false,
        navigationHistory: [sloth],
        onNavigateBack: noop,
        onSelectFromHistory: noop,
        onToggleBookmark: noop,
        onOpenSearchSheet: noop,
        onOpenCompareModal: noop,
        onOpenLineageSheet: noop,
        onSelectRandomTaxon: noop,
      }),
    );
    assert.ok(slothHtml.includes('Wikimedia Commons'));
  });

  test('2. SpatialCrossroadsView renders ExtinctionBadge on ancestor, children, and sisters', () => {
    const dinosauria = SEED_TAXA_BY_ID['dinosauria']!;
    const html = renderToStaticMarkup(
      createElement(SpatialCrossroadsView, {
        selectedTaxon: dinosauria,
        parentTaxon: taxonomyDatabase.getParentTaxon('dinosauria'),
        directChildren: taxonomyDatabase.getChildren('dinosauria'),
        sisterTaxa: taxonomyDatabase.getSisterTaxa('dinosauria'),
        ancestrySteps: taxonomyDatabase.getAncestryToLuca('dinosauria'),
        isLoadingDetails: false,
        onSelectTaxon: noop,
        onOpenLineageSheet: noop,
        onOpenCompareWith: noop,
      }),
    );
    assert.ok(html.includes('Alive (Extant)'));
    assert.ok(html.includes('Extinct'));
  });

  test('3. SearchOverlaySheet renders ExtinctionBadge on typeahead and featured items', () => {
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const html = renderToStaticMarkup(
      createElement(SearchOverlaySheet, {
        searchQuery: 'tyrannosaurus',
        onSearchQueryChanged: noop,
        typeaheadResults: [trex, human],
        allSearchResults: [trex, human],
        onlineSearchResults: [],
        showAllResultsModal: false,
        onOpenShowAllResults: noop,
        onDismissShowAllResults: noop,
        isSearchingOnline: false,
        selectedDomainFilter: null,
        filterExtinctOnly: null,
        filterBookmarkedOnly: false,
        bookmarkedCount: 2,
        featuredTaxa: [human, trex],
        selectedTaxonId: human.id,
        onSelectDomainFilter: noop,
        onSelectExtinctFilter: noop,
        onToggleBookmarkedFilter: noop,
        onClearAllFilters: noop,
        onSelectTaxon: noop,
        onDismiss: noop,
      }),
    );
    assert.ok(html.includes('Alive (Extant)'));
    assert.ok(html.includes('Extinct'));
    assert.ok(html.includes('taxon-card-media'), 'Featured cards must use contained .taxon-card-media');
    assert.ok(html.includes('taxon-rich-card'), 'Featured cards must use .taxon-rich-card');
    assert.ok(html.includes('Modern Human'), 'Featured card must display common name');
    assert.ok(html.includes('Homo sapiens'), 'Featured card must display scientific name');
    assert.ok(html.includes('SPECIES'), 'Featured card must display rank tag');
    assert.ok(html.includes('High globular braincase'), 'Featured card must display defining trait snippet');
  });

  test('4. FieldGuideScreen renders ExtinctionBadge and handles 0/0 PROTIST progress without NaN', () => {
    const html = renderToStaticMarkup(
      createElement(FieldGuideScreen, {
        discoveredIds: new Set(['homo-sapiens', 'tyrannosaurus-rex']),
        bookmarkedIds: new Set(['homo-sapiens']),
        leaps: EVOLUTIONARY_LEAPS,
        allTaxa: taxonomyDatabase.getAllTaxa(),
        activeTab: 'discovered',
        activeDomain: null,
        activeLens: 'grid',
        onSelectTaxon: noop,
        onSelectRandomUndiscovered: noop,
      }),
    );
    assert.ok(html.includes('Alive (Extant)'));
    assert.ok(html.includes('Extinct'));
    assert.equal(html.includes('NaN'), false, 'FieldGuideScreen must never emit NaN');
    assert.ok(html.includes('0 / 0'), 'PROTIST 0/0 domain progress must render 0 / 0');
    assert.ok(html.includes('width:0%'), 'PROTIST 0/0 progress bar must have width:0%');
  });

  test('5. MrcaCompareModal renders ExtinctionBadge on endpoint cards (and focalTaxon fallback)', () => {
    const comparison = taxonomyDatabase.computeMrcaComparison('homo-sapiens', 'tyrannosaurus-rex');
    assert.ok(comparison);
    const html = renderToStaticMarkup(
      createElement(MrcaCompareModal, {
        comparison,
        compareSearchQuery: '',
        compareSearchResults: [],
        isSearchingCompareOnline: false,
        isResolvingCompareTarget: false,
        onCompareSearchQueryChange: noop,
        onSelectCompareTarget: noop,
        onSwapComparedTaxa: noop,
        onJumpToTaxon: noop,
        onDismiss: noop,
      }),
    );
    assert.ok(html.includes('Alive (Extant)'));
    assert.ok(html.includes('Extinct'));

    const fallbackHtml = renderToStaticMarkup(
      createElement(MrcaCompareModal, {
        comparison: null,
        focalTaxon: SEED_TAXA_BY_ID['tyrannosaurus-rex']!,
        compareSearchQuery: '',
        compareSearchResults: [],
        isSearchingCompareOnline: false,
        isResolvingCompareTarget: false,
        onCompareSearchQueryChange: noop,
        onSelectCompareTarget: noop,
        onSwapComparedTaxa: noop,
        onJumpToTaxon: noop,
        onDismiss: noop,
      }),
    );
    assert.ok(fallbackHtml.includes('Extinct'));
    assert.ok(fallbackHtml.includes('Tyrannosaurus rex'));
  });

  test('6. WhosCloserGameScreen renders ExtinctionBadge on anchor and candidate cards', () => {
    const html = renderToStaticMarkup(
      createElement(WhosCloserGameScreen, {
        challenges: WHOS_CLOSER_CHALLENGES,
        currentChallengeIndex: 2, // challenge-trex: T. rex vs Ostrich & Triceratops
        selectedCandidateId: 'struthio-camelus',
        score: 1,
        streak: 1,
        totalAnswered: 1,
        onAnswerSelected: noop,
        onNextChallenge: noop,
        onInspectMrcaInComparator: noop,
        onJumpToTaxon: noop,
        onOpenFreeComparator: noop,
      }),
    );
    assert.ok(html.includes('Alive (Extant)'));
    assert.ok(html.includes('Extinct'));
  });
});

describe('R4 Compliance: AboutProvenanceSheet', () => {
  test('renders educational/no-warranty/wildlife-safety/privacy/licensing disclaimers and all 14 hosts', () => {
    const html = renderToStaticMarkup(
      createElement(AboutProvenanceSheet, {
        provenanceLedger: [
          {
            id: 'prov-1',
            sourceApi: 'OpenTreeOfLife',
            requestUrl: 'https://api.opentreeoflife.org/v3/tree_of_life/mrca',
            timestampIso: '2026-12-25T00:00:00.000Z',
            latencyMs: 42,
            fromCache: false,
            status: 'ok',
            license: 'CC0',
          },
        ],
        seedTaxonCount: taxonomyDatabase.getSeedTaxonCount(),
        absorbedTaxonCount: 0,
        onClearCache: noop,
        onDismiss: noop,
      }),
    );

    const lower = html.toLowerCase();
    assert.ok(lower.includes('educational and informational purposes'));
    assert.ok(lower.includes('without warranty'));
    assert.ok(lower.includes('no guarantee of scientific accuracy'));
    assert.ok(lower.includes('do not eat, forage, or handle wildlife'));
    assert.ok(lower.includes('mit license'));
    assert.ok(lower.includes('zero cookies, zero third-party analytics or tracking'));
    assert.ok(html.includes('https://kosterman.com/privacy.html'));
    assert.ok(lower.includes('visitor ip address'));
    assert.ok(lower.includes('no google, android, or google play endorsement'));
    assert.ok(lower.includes('null license are excluded'));
    assert.ok(lower.includes('extmetadata'));

    for (const host of ALLOWED_SCIENTIFIC_HOSTS) {
      assert.ok(html.includes(host), `AboutProvenanceSheet missing host ${host}`);
    }
    assert.ok(html.includes('https://api.opentreeoflife.org/v3/tree_of_life/mrca'));
    assert.ok(html.includes('data-testid="refresh_app_button"'));
    assert.ok(html.includes('data-testid="clear_local_cache_button"'));
  });
});

describe('LineageCladogramSheet native dialog and flex sizing', () => {
  test('renders native modal dialog markup with all ancestry steps and extinction badges', () => {
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;
    const humanSteps = taxonomyDatabase.getAncestryToLuca(human.id);
    const humanHtml = renderToStaticMarkup(
      createElement(LineageCladogramSheet, {
        selectedTaxon: human,
        ancestrySteps: humanSteps,
        onSelectTaxon: noop,
        onDismiss: noop,
      }),
    );

    assert.ok(humanHtml.startsWith('<dialog '), 'Expected native <dialog> root element');
    assert.ok(humanHtml.includes('pwa-dialog-sheet'));
    assert.ok(humanHtml.includes('lineage-dialog-sheet'));
    assert.ok(humanHtml.includes('closedby="any"'));
    assert.ok(humanHtml.includes('data-testid="lineage_cladogram_modal"'));
    assert.ok(humanHtml.includes('data-testid="close_lineage_sheet_button"'));
    assert.equal(humanHtml.includes('role="dialog"'), false, 'Native <dialog> must omit role="dialog"');
    assert.equal(humanHtml.includes('aria-modal'), false, 'Native <dialog> must omit aria-modal');
    assert.ok(humanHtml.includes('Alive (Extant)'));

    for (const step of humanSteps) {
      assert.ok(
        humanHtml.includes(`data-testid="ancestry_step_${step.taxon.id}"`),
        `Missing ancestry step for ${step.taxon.id}`,
      );
    }

    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const trexSteps = taxonomyDatabase.getAncestryToLuca(trex.id);
    const trexHtml = renderToStaticMarkup(
      createElement(LineageCladogramSheet, {
        selectedTaxon: trex,
        ancestrySteps: trexSteps,
        onSelectTaxon: noop,
        onDismiss: noop,
      }),
    );
    assert.ok(trexHtml.includes('Extinct'));
    for (const step of trexSteps) {
      assert.ok(
        trexHtml.includes(`data-testid="ancestry_step_${step.taxon.id}"`),
        `Missing ancestry step for ${step.taxon.id}`,
      );
    }
  });

  test('.modal-sheet-body uses flex: 1 1 auto so height: auto flex column never collapses to 0px', () => {
    const css = readFileSync(resolve(import.meta.dirname, '..', 'src/styles/mobileTheme.css'), 'utf8');
    const match = css.match(/\.modal-sheet-body\s*\{([^}]*)\}/);
    assert.ok(match, 'Expected .modal-sheet-body rule in src/styles/mobileTheme.css');
    const bodyRule = match[1]!;
    assert.ok(bodyRule.includes('flex: 1 1 auto;'), '.modal-sheet-body must use flex: 1 1 auto;');
    assert.equal(bodyRule.includes('flex: 1 1 0;'), false, '.modal-sheet-body must not use flex: 1 1 0;');
  });
});

describe('PaleoMapSheet dynamic 2D atlas SSR rendering', () => {
  test('renders modal dialog and inline aside with dynamic horizon localities, ICS metadata, and GPlates land paths', () => {
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;

    const cretaceousHtml = renderToStaticMarkup(
      createElement(PaleoMapSheet, {
        focalTaxon: trex,
        scrubbedAgeMa: 67,
        periodFilter: 'Cretaceous',
        liveLocalities: SEED_PALEO_LOCALITIES,
        gplatesLandPaths: ['M100,100 L140,100 L140,140 Z'],
        gplatesSvgPaths: ['M100,100 L140,100'],
        gplatesAgeMa: 67,
        macrostratInterval: {
          name: 'Maastrichtian',
          intType: 'age',
          color: '#F2FA8C',
          bAge: 72.1,
          tAge: 66.0,
        },
        isInlinePanel: false,
        onScrubAgeChange: noop,
        onPeriodFilterChange: noop,
        onFetchPbdbLocalities: noop,
        onFetchGplatesCoastlines: noop,
        onSelectLocality: noop,
        onDismiss: noop,
      }),
    );

    assert.ok(cretaceousHtml.startsWith('<dialog '));
    assert.ok(cretaceousHtml.includes('data-testid="paleomap_sheet"'));
    assert.ok(cretaceousHtml.includes('data-testid="paleomap_age_slider"'));
    assert.ok(cretaceousHtml.includes('data-testid="paleomap_period_select"'));
    assert.ok(cretaceousHtml.includes('data-testid="paleomap_temporal_badge"'));
    assert.ok(cretaceousHtml.includes('data-testid="paleomap_fullscreen_toggle"'));
    assert.ok(cretaceousHtml.includes('data-testid="paleomap_locality_inspector"'));
    const canvasIdx = cretaceousHtml.indexOf('paleomap-canvas-wrap');
    const toolbarIdx = cretaceousHtml.indexOf('paleomap-toolbar');
    assert.ok(canvasIdx !== -1 && toolbarIdx !== -1 && canvasIdx < toolbarIdx, 'Map canvas must render before toolbar controls');
    assert.ok(cretaceousHtml.includes('Maastrichtian'));
    assert.ok(cretaceousHtml.includes('gplates-overlay is-visible'));
    assert.ok(cretaceousHtml.includes('atlas-offline-land-layer is-faded-out'));
    assert.ok(cretaceousHtml.includes('atlas-labels-overlay'));
    assert.ok(cretaceousHtml.includes('data-testid="paleomap_toggle_contemporaries"'));
    assert.ok(cretaceousHtml.includes('aria-pressed="false"'));
    assert.ok(cretaceousHtml.includes('data-testid="paleomap_phase_status"'));
    assert.ok(cretaceousHtml.includes('Tyrannosaurus rex'));

    const trexTrackedHtml = renderToStaticMarkup(
      createElement(PaleoMapSheet, {
        focalTaxon: trex,
        scrubbedAgeMa: 30,
        periodFilter: 'Paleogene-Neogene',
        liveLocalities: SEED_PALEO_LOCALITIES,
        gplatesLandPaths: [],
        gplatesSvgPaths: [],
        gplatesAgeMa: null,
        onScrubAgeChange: noop,
        onPeriodFilterChange: noop,
        onFetchPbdbLocalities: noop,
        onFetchGplatesCoastlines: noop,
        onSelectLocality: noop,
      }),
    );
    assert.ok(trexTrackedHtml.includes('data-pin-state="tracked-fossil"'));
    assert.ok(trexTrackedHtml.includes('Tracking buried'));

    const trexModernHtml = renderToStaticMarkup(
      createElement(PaleoMapSheet, {
        focalTaxon: trex,
        scrubbedAgeMa: 0,
        periodFilter: 'Quaternary-Modern',
        liveLocalities: SEED_PALEO_LOCALITIES,
        gplatesLandPaths: [],
        gplatesSvgPaths: [],
        gplatesAgeMa: null,
        onScrubAgeChange: noop,
        onPeriodFilterChange: noop,
        onFetchPbdbLocalities: noop,
        onFetchGplatesCoastlines: noop,
        onSelectLocality: noop,
      }),
    );
    assert.ok(trexModernHtml.includes('data-pin-state="modern-dig-site"'));
    assert.ok(trexModernHtml.includes('Modern Found Location'));

    const permianInlineHtml = renderToStaticMarkup(
      createElement(PaleoMapSheet, {
        focalTaxon: human,
        scrubbedAgeMa: 280,
        periodFilter: 'Permian',
        showContemporaries: true,
        liveLocalities: SEED_PALEO_LOCALITIES,
        gplatesLandPaths: [],
        gplatesSvgPaths: [],
        gplatesAgeMa: 67, // intentionally stale — must NOT render!
        isInlinePanel: true,
        onScrubAgeChange: noop,
        onPeriodFilterChange: noop,
        onFetchPbdbLocalities: noop,
        onFetchGplatesCoastlines: noop,
        onSelectLocality: noop,
      }),
    );

    assert.ok(permianInlineHtml.startsWith('<aside '));
    assert.ok(permianInlineHtml.includes('data-testid="paleomap_inline_panel"'));
    assert.ok(permianInlineHtml.includes('Dimetrodon grandis'));
    assert.ok(permianInlineHtml.includes('class="atlas-landmasses"'));
    assert.equal(permianInlineHtml.includes('gplates-overlay is-visible'), false, 'Stale 67 Ma GPlates paths must not render at 280 Ma');

    const loadingEmptyHtml = renderToStaticMarkup(
      createElement(PaleoMapSheet, {
        focalTaxon: human,
        scrubbedAgeMa: 27.9,
        periodFilter: 'Paleogene-Neogene',
        liveLocalities: [],
        gplatesSvgPaths: [],
        gplatesAgeMa: null,
        isLoadingPbdb: true,
        onScrubAgeChange: noop,
        onPeriodFilterChange: noop,
        onFetchPbdbLocalities: noop,
        onFetchGplatesCoastlines: noop,
        onSelectLocality: noop,
      }),
    );
    assert.ok(loadingEmptyHtml.includes('data-testid="paleomap_empty_horizon_status"'));
    assert.ok(loadingEmptyHtml.includes('Loading PBDB fossils'));

    const idleEmptyHtml = renderToStaticMarkup(
      createElement(PaleoMapSheet, {
        focalTaxon: human,
        scrubbedAgeMa: 27.9,
        periodFilter: 'Paleogene-Neogene',
        liveLocalities: [],
        gplatesSvgPaths: [],
        gplatesAgeMa: null,
        isLoadingPbdb: false,
        onScrubAgeChange: noop,
        onPeriodFilterChange: noop,
        onFetchPbdbLocalities: noop,
        onFetchGplatesCoastlines: noop,
        onSelectLocality: noop,
      }),
    );
    assert.ok(idleEmptyHtml.includes('data-testid="paleomap_empty_horizon_status"'));
    assert.ok(idleEmptyHtml.includes('had not evolved yet at 27.9 Ma'));
  });

  test('PaleoMapSheet evaluates temporal badge at exact scrubbedAgeMa instead of coarse periodFilter bucket', () => {
    const chalicotheriinae = {
      ...SEED_TAXA_BY_ID['tyrannosaurus-rex']!,
      id: 'chalicotheriinae',
      scientificName: 'Chalicotheriinae',
      commonName: 'Family of extinct mammals',
      isExtinct: true,
      temporalRange: '~23 – 0.012 Ma',
      geologicalPeriod: 'Paleogene-Neogene',
      stratigraphy: undefined,
    };

    const atZeroHtml = renderToStaticMarkup(
      createElement(PaleoMapSheet, {
        focalTaxon: chalicotheriinae,
        scrubbedAgeMa: 0,
        periodFilter: 'Quaternary-Modern',
        liveLocalities: [],
        gplatesSvgPaths: [],
        gplatesAgeMa: null,
        onScrubAgeChange: noop,
        onPeriodFilterChange: noop,
        onFetchPbdbLocalities: noop,
        onFetchGplatesCoastlines: noop,
        onSelectLocality: noop,
      }),
    );
    assert.ok(atZeroHtml.includes('is-extinct'), 'Expected extinct badge class at 0 Ma');
    assert.ok(atZeroHtml.includes('† EXT'), 'Expected † EXT badge for Chalicotheriinae at 0 Ma');
    assert.equal(atZeroHtml.includes('● LIVE'), false, 'Extinct Chalicotheriinae must NEVER show ● LIVE at 0 Ma');

    const atMioceneHtml = renderToStaticMarkup(
      createElement(PaleoMapSheet, {
        focalTaxon: chalicotheriinae,
        scrubbedAgeMa: 11.5,
        periodFilter: 'Paleogene-Neogene',
        liveLocalities: [],
        gplatesSvgPaths: [],
        gplatesAgeMa: null,
        onScrubAgeChange: noop,
        onPeriodFilterChange: noop,
        onFetchPbdbLocalities: noop,
        onFetchGplatesCoastlines: noop,
        onSelectLocality: noop,
      }),
    );
    assert.ok(atMioceneHtml.includes('● LIVE'), 'Expected ● LIVE badge for Chalicotheriinae at 11.5 Ma');

    const atOligoceneHtml = renderToStaticMarkup(
      createElement(PaleoMapSheet, {
        focalTaxon: chalicotheriinae,
        scrubbedAgeMa: 35,
        periodFilter: 'Paleogene-Neogene',
        liveLocalities: [],
        gplatesSvgPaths: [],
        gplatesAgeMa: null,
        onScrubAgeChange: noop,
        onPeriodFilterChange: noop,
        onFetchPbdbLocalities: noop,
        onFetchGplatesCoastlines: noop,
        onSelectLocality: noop,
      }),
    );
    assert.ok(atOligoceneHtml.includes('⏳ PRE'), 'Expected ⏳ PRE badge for Chalicotheriinae at 35 Ma');
  });

  test('ExploreStage renders timelapse PaleoMap launcher and AppErrorBoundary renders children', () => {
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;
    const exploreHtml = renderToStaticMarkup(
      createElement(
        AppErrorBoundary,
        null,
        createElement(ExploreStage, {
          selectedTaxon: human,
          parentTaxon: taxonomyDatabase.getParentTaxon(human.id),
          directChildren: taxonomyDatabase.getChildren(human.id),
          sisterTaxa: taxonomyDatabase.getSisterTaxa(human.id),
          ancestrySteps: taxonomyDatabase.getAncestryToLuca(human.id),
          isBookmarked: true,
          isLoadingDetails: false,
          canNavigateBack: false,
          navigationHistory: [human],
          onNavigateBack: noop,
          onSelectFromHistory: noop,
          onToggleBookmark: noop,
          onOpenSearchSheet: noop,
          onOpenCompareModal: noop,
          onOpenLineageSheet: noop,
          onOpenPaleoMapSheet: noop,
          onOpenAboutSheet: noop,
          onSelectRandomTaxon: noop,
          onSelectTaxon: noop,
          onOpenCompareWith: noop,
        }),
      ),
    );
    assert.ok(exploreHtml.includes('data-testid="timelapse_open_paleomap_button"'));
    assert.ok(exploreHtml.includes('data-testid="selected_taxon_overview_banner"'));
  });

  test('crashDiagnostics round-trips Unicode Base64 payload and AppErrorBoundary renders copyable report UI', async () => {
    const {
      CRASH_REPORT_PREFIX,
      captureCrashReport,
      decodeCrashReportBase64,
      recordDiagnosticBreadcrumb,
    } = await import('../src/services/crashDiagnostics.ts');

    recordDiagnosticBreadcrumb('paleomap_zoom', { from: 1, to: 1.5, ageMa: 27.9 });
    const captured = captureCrashReport(
      new TypeError('Failed on 27.9 Ma — 🗺️ 0.8°S → 29.6°E'),
      { source: 'error-boundary', componentStack: '\n    in PaleoMapSheet' },
    );

    assert.ok(captured.encoded.startsWith(CRASH_REPORT_PREFIX));
    const decoded = decodeCrashReportBase64(captured.encoded);
    assert.ok(decoded);
    assert.equal(decoded.v, 1);
    assert.equal(decoded.name, 'TypeError');
    assert.equal(decoded.message, 'Failed on 27.9 Ma — 🗺️ 0.8°S → 29.6°E');
    assert.equal(decoded.componentStack, '\n    in PaleoMapSheet');
    assert.ok(decoded.breadcrumbs.some((b) => b.event === 'paleomap_zoom'));
    assert.equal(decodeCrashReportBase64('INVALID_DATA'), null);

    const boundary = new AppErrorBoundary({ children: null });
    const derived = AppErrorBoundary.getDerivedStateFromError(
      new Error('Zoom crash test — 🗺️'),
    );
    boundary.state = { ...boundary.state, ...derived };
    const fallbackHtml = renderToStaticMarkup(boundary.render() as ReturnType<typeof createElement>);

    assert.ok(fallbackHtml.includes('data-testid="copy_crash_report_button"'));
    assert.ok(fallbackHtml.includes('data-testid="crash_report_base64_output"'));
    assert.ok(fallbackHtml.includes('data-testid="recover_close_sheet_button"'));
    assert.ok(fallbackHtml.includes(CRASH_REPORT_PREFIX));
  });

  test('SpeciesSpotlightCard and TaxonImageLightboxDialog render swipeable multi-rank galleries and full-screen dialog', () => {
    const dinosauria = SEED_TAXA_BY_ID['dinosauria']!;
    const dinoHtml = renderToStaticMarkup(
      createElement(SpeciesSpotlightCard, {
        taxon: dinosauria,
        stepCountToLuca: taxonomyDatabase.getAncestryToLuca(dinosauria.id).length - 1,
        isBookmarked: false,
        isLoadingDetails: false,
        canNavigateBack: false,
        navigationHistory: [dinosauria],
        onNavigateBack: noop,
        onSelectFromHistory: noop,
        onToggleBookmark: noop,
        onOpenSearchSheet: noop,
        onOpenCompareModal: noop,
        onOpenLineageSheet: noop,
        onSelectRandomTaxon: noop,
        onSelectTaxon: noop,
      }),
    );

    assert.ok(dinoHtml.includes('data-testid="spotlight_media_gallery"'));
    assert.ok(dinoHtml.includes('aria-roledescription="carousel"'));
    assert.ok(dinoHtml.includes('data-testid="spotlight_fullscreen_button"'));
    assert.ok(dinoHtml.includes('data-testid="spotlight_gallery_dot_0"'));
    assert.ok(dinoHtml.includes('data-testid="spotlight_representative_label"'));
    // Dinosauria includes living birds (Aves), so it displays Alive (Extant)
    assert.ok(dinoHtml.includes('Alive (Extant)'));

    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const lightboxHtml = renderToStaticMarkup(
      createElement(TaxonImageLightboxDialog, {
        taxon: dinosauria,
        slides: [
          {
            id: 'slide-1',
            imageUrl: '/images/taxa/tyrannosaurus-rex.webp',
            source: 'EditorialReconstruction',
            license: 'CC0 1.0 Public Domain',
            attribution: 'Clade Explorer Paleoart',
            representativeTaxon: {
              id: trex.id,
              scientificName: trex.scientificName,
              commonName: trex.commonName,
              isExtinct: true,
            },
            caption: 'Representative: Tyrannosaurus rex',
          },
          {
            id: 'slide-2',
            imageUrl: '/images/taxa/archaeopteryx-lithographica.webp',
            source: 'EditorialReconstruction',
            license: 'CC0 1.0 Public Domain',
            attribution: 'Clade Explorer Paleoart',
          },
        ],
        initialIndex: 0,
        onSelectRepresentativeTaxon: noop,
        onDismiss: noop,
      }),
    );

    assert.ok(lightboxHtml.includes('<dialog'));
    assert.ok(lightboxHtml.includes('data-testid="taxon_image_lightbox_dialog"'));
    assert.ok(lightboxHtml.includes('data-testid="close_lightbox_button"'));
    assert.ok(lightboxHtml.includes('data-testid="lightbox_zoom_toggle_button"'));
    assert.ok(lightboxHtml.includes('data-testid="lightbox_slide_counter"'));
    assert.ok(lightboxHtml.includes('1 / 2'));
    assert.ok(lightboxHtml.includes('data-testid="lightbox_explore_representative_button"'));
    assert.ok(lightboxHtml.includes('CC0 1.0 Public Domain'));
    assert.ok(lightboxHtml.includes('taxon-lightbox-nav-layer"'));
    assert.ok(!lightboxHtml.includes('taxon-lightbox-nav-layer is-hidden'));
    assert.ok(lightboxHtml.includes('data-testid="lightbox_next_button"'));

    // Zoomed initial state locks track scrolling, applies transform, and shows reset badge
    const zoomedLightboxHtml = renderToStaticMarkup(
      createElement(TaxonImageLightboxDialog, {
        taxon: dinosauria,
        slides: [
          {
            id: 'slide-1',
            imageUrl: '/images/taxa/tyrannosaurus-rex.webp',
            source: 'EditorialReconstruction',
            license: 'CC0 1.0 Public Domain',
            attribution: 'Clade Explorer Paleoart',
          },
          {
            id: 'slide-2',
            imageUrl: '/images/taxa/archaeopteryx-lithographica.webp',
            source: 'EditorialReconstruction',
            license: 'CC0 1.0 Public Domain',
            attribution: 'Clade Explorer Paleoart',
          },
        ],
        initialIndex: 0,
        initialZoom: 2.4,
        onDismiss: noop,
      }),
    );

    assert.ok(zoomedLightboxHtml.includes('is-zoom-locked'));
    assert.ok(zoomedLightboxHtml.includes('taxon-lightbox-nav-layer is-hidden'));
    assert.ok(zoomedLightboxHtml.includes('translate3d(0px, 0px, 0) scale(2.4)'));
    assert.ok(zoomedLightboxHtml.includes('2.4× ↺'));
  });

  test('SpatialCrossroadsView renders semantic two-line focal timelapse pill with aria-current="step"', () => {
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;
    const humanSteps = taxonomyDatabase.getAncestryToLuca(human.id);
    const humanCrossroadsHtml = renderToStaticMarkup(
      createElement(SpatialCrossroadsView, {
        selectedTaxon: human,
        parentTaxon: taxonomyDatabase.getParentTaxon(human.id),
        directChildren: [],
        sisterTaxa: [],
        ancestrySteps: humanSteps,
        isLoadingDetails: false,
        onSelectTaxon: noop,
        onOpenLineageSheet: noop,
        onOpenCompareWith: noop,
      }),
    );

    assert.ok(humanCrossroadsHtml.includes('<nav aria-label="Evolutionary lineage steps">'));
    assert.ok(humanCrossroadsHtml.includes('<ol class="timelapse-ribbon">'));
    assert.ok(humanCrossroadsHtml.includes('aria-current="step"'));
    assert.ok(humanCrossroadsHtml.includes('<em class="timelapse-current-sci">Homo sapiens</em>'));
    assert.ok(humanCrossroadsHtml.includes('<span class="timelapse-current-rank">SPECIES</span>'));
    assert.ok(humanCrossroadsHtml.includes('<span>Modern Human</span>'));

    const pachySpecies = {
      ...human,
      id: 'online-pachy-wyomingensis',
      scientificName: 'Pachycephalosaurus wyomingensis',
      commonName: 'Species of pachycephalosaurid dinosaurs',
      rank: 'species' as const,
      isExtinct: true,
    };
    const pachySteps = [
      ...humanSteps.slice(0, 2),
      {
        stepIndex: 2,
        totalSteps: 3,
        taxon: pachySpecies,
        divergenceAge: 'Late Cretaceous',
        isRoot: false,
        isTarget: true,
      },
    ];
    const pachyCrossroadsHtml = renderToStaticMarkup(
      createElement(SpatialCrossroadsView, {
        selectedTaxon: pachySpecies,
        parentTaxon: humanSteps[1]!.taxon,
        directChildren: [],
        sisterTaxa: [],
        ancestrySteps: pachySteps,
        isLoadingDetails: false,
        onSelectTaxon: noop,
        onOpenLineageSheet: noop,
        onOpenCompareWith: noop,
      }),
    );

    assert.ok(pachyCrossroadsHtml.includes('aria-current="step"'));
    assert.ok(pachyCrossroadsHtml.includes('<span>Pachycephalosaurus wyomingensis</span>'));
    assert.ok(pachyCrossroadsHtml.includes('<span class="timelapse-current-tag">Selected</span>'));
    assert.ok(pachyCrossroadsHtml.includes('<span class="timelapse-current-rank">SPECIES</span>'));
    assert.equal(pachyCrossroadsHtml.includes('Species of pachycephalosaurid dinosaurs'), false);
  });

  test('SpatialCrossroadsView renders sticky daughter header and informative card snippets', () => {
    const amniota = SEED_TAXA_BY_ID['amniota']!;
    const gnorhimo = {
      ...amniota,
      id: 'online-gnorhimo-ssr',
      scientificName: 'Gnorhimosuchus',
      commonName: null,
      rank: 'genus' as const,
      isExtinct: true,
      geologicalPeriod: 'Permian (Kungurian)',
      temporalRange: '~277.3 – 274.4 Ma',
      synapomorphy: 'Fossil descendant sub-clade of Amniota',
      description: 'Extinct daughter lineage of Amniota, documented in the Paleobiology Database.',
      parentId: amniota.id,
      childrenIds: [],
    };
    const html = renderToStaticMarkup(
      createElement(SpatialCrossroadsView, {
        selectedTaxon: amniota,
        parentTaxon: taxonomyDatabase.getParentTaxon(amniota.id),
        directChildren: [gnorhimo],
        sisterTaxa: [],
        ancestrySteps: taxonomyDatabase.getAncestryToLuca(amniota.id),
        isLoadingDetails: false,
        onSelectTaxon: noop,
        onOpenLineageSheet: noop,
        onOpenCompareWith: noop,
      }),
    );

    assert.ok(html.includes('data-testid="descendants_sticky_header"'));
    assert.ok(html.includes('DIVERGING DAUGHTER LINEAGES OF'));
    assert.ok(html.includes('Permian (Kungurian) • ~277.3 – 274.4 Ma'));
    assert.equal(html.includes('Fossil descendant sub-clade of Amniota'), false);

    const css = readFileSync(resolve(import.meta.dirname, '..', 'src/styles/mobileTheme.css'), 'utf8');
    const stickyMatch = css.match(/\.crossroads-sticky-bar\s*\{([^}]*)\}/);
    assert.ok(stickyMatch, 'Expected .crossroads-sticky-bar rule in src/styles/mobileTheme.css');
    assert.ok(stickyMatch[1]!.includes('position: sticky;'));
    assert.ok(stickyMatch[1]!.includes('top: 0;'));
  });

  test('SpeciesSpotlightCard keeps high-level prose visible and puts rich scientific detail inside closed native <details> disclosures', () => {
    const therapsida = SEED_TAXA_BY_ID['therapsida']!;
    const enrichedTherapsida = {
      ...therapsida,
      enrichment: {
        wikiExtract:
          'Therapsida is a major group of synapsids that includes mammals and their extinct Permian–Triassic relatives.',
        wikipediaUrl: 'https://en.wikipedia.org/wiki/Therapsida',
        inatObservationCount: 54321,
        gbifDescendantCount: 6500,
        pbdbOccurrenceCount: 4210,
      },
    };
    const html = renderToStaticMarkup(
      createElement(SpeciesSpotlightCard, {
        taxon: enrichedTherapsida,
        stepCountToLuca: taxonomyDatabase.getAncestryToLuca(therapsida.id).length - 1,
        directChildrenCount: 4,
        isBookmarked: false,
        isLoadingDetails: false,
        canNavigateBack: false,
        navigationHistory: [enrichedTherapsida],
        onNavigateBack: noop,
        onSelectFromHistory: noop,
        onToggleBookmark: noop,
        onOpenSearchSheet: noop,
        onOpenCompareModal: noop,
        onOpenLineageSheet: noop,
        onOpenPaleoMapSheet: noop,
        onOpenAboutSheet: noop,
        onSelectRandomTaxon: noop,
      }),
    );

    // High-level summary stays visible
    assert.ok(html.includes('Permian radiation of synapsids'));
    assert.ok(html.includes('data-testid="spotlight_details_accordion"'));

    // Every <details> panel is closed by default
    const detailsOpenMatches = html.match(/<details[^>]*\bopen(?:\s|=|>)/g);
    assert.equal(detailsOpenMatches, null);

    // No headings inside <summary>
    const summaries = [...html.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)].map((m) => m[1]!);
    assert.ok(summaries.length >= 3);
    for (const summary of summaries) {
      assert.equal(/<h[1-6]\b/i.test(summary), false, 'Do not place heading tags inside <summary>');
    }

    // Searchable rich scientific details are present in closed <details>
    assert.ok(html.includes('eupelycosaurian') || html.includes('Permian–Triassic relatives'));
    assert.ok(html.includes('Roadian'));
    assert.ok(html.includes('Karoo Basin'));
    assert.ok(html.includes('Secondary palate') || html.includes('secondary palate'));
    assert.ok(html.includes('4,210'));
    assert.ok(html.includes('54,321'));
    assert.ok(html.includes('https://en.wikipedia.org/wiki/Therapsida'));
    assert.ok(html.includes('https://paleobiodb.org/classic/checkTaxonInfo?taxon_name=Therapsida'));
  });
});
