import assert from 'node:assert/strict';
import { register } from 'node:module';
import { describe, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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
  { SpeciesSpotlightCard },
  { SpatialCrossroadsView },
  { SearchOverlaySheet },
  { FieldGuideScreen },
  { MrcaCompareModal },
  { WhosCloserGameScreen },
  { AboutProvenanceSheet },
] = await Promise.all([
  import('../src/components/shell/BottomModeDock.tsx'),
  import('../src/components/explore/SpeciesSpotlightCard.tsx'),
  import('../src/components/explore/SpatialCrossroadsView.tsx'),
  import('../src/components/modals/SearchOverlaySheet.tsx'),
  import('../src/components/fieldguide/FieldGuideScreen.tsx'),
  import('../src/components/modals/MrcaCompareModal.tsx'),
  import('../src/components/game/WhosCloserGameScreen.tsx'),
  import('../src/components/sheets/AboutProvenanceSheet.tsx'),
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
  test('renders educational/no-warranty/wildlife-safety/privacy/licensing disclaimers and all 13 hosts', () => {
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
    assert.ok(lower.includes('zero cookies, zero analytics or tracking'));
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
