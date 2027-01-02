import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { SEED_TAXA_BY_ID } from '../src/data/seedTaxa/index.ts';
import type { TaxonNode } from '../src/domain/contracts.ts';
import {
  getCladeGeologicalPeriod,
  getTaxonTemporalStatus,
} from '../src/domain/geochronology.ts';
import type { PwaRouteState } from '../src/domain/routeContracts.ts';
import {
  DEFAULT_PWA_ROUTE_STATE,
  formatUrlSearch,
  getTaxonMapDefaultAgeMa,
  getTaxonRepresentativeAgeMa,
  parseSearchQueryParam,
  parseUrlSearch,
  resolveBackAction,
  resolveTaxonIdFromParam,
  toCladeTemporalShape,
  urlStateCodec,
} from '../src/domain/urlState.ts';

describe('PWA URL-State Codec & Temporal Adapters (WS-5)', () => {
  test('DEFAULT_PWA_ROUTE_STATE matches locked Phase 0 defaults and formats cleanly', () => {
    assert.equal(DEFAULT_PWA_ROUTE_STATE.mode, 'explore');
    assert.equal(DEFAULT_PWA_ROUTE_STATE.selectedTaxonId, 'homo-sapiens');
    assert.equal(DEFAULT_PWA_ROUTE_STATE.compareTaxonId, null);
    assert.equal(DEFAULT_PWA_ROUTE_STATE.activeSheet, null);
    assert.equal(DEFAULT_PWA_ROUTE_STATE.activeJourneyId, null);
    assert.equal(DEFAULT_PWA_ROUTE_STATE.activeJourneyStep, 0);
    assert.equal(DEFAULT_PWA_ROUTE_STATE.scrubbedAgeMa, null);
    assert.equal(DEFAULT_PWA_ROUTE_STATE.periodFilter, 'all');
    assert.equal(DEFAULT_PWA_ROUTE_STATE.domainFilter, null);
    assert.equal(DEFAULT_PWA_ROUTE_STATE.fieldGuideTab, 'discovered');
    assert.equal(DEFAULT_PWA_ROUTE_STATE.fieldGuideLens, 'grid');
    assert.equal(formatUrlSearch(DEFAULT_PWA_ROUTE_STATE), '');
  });

  test('resolveTaxonIdFromParam resolves canonical IDs, legacy aliases, synonyms, and verifies taxaById membership', () => {
    assert.equal(
      resolveTaxonIdFromParam('tyrannosaurus-rex', SEED_TAXA_BY_ID),
      'tyrannosaurus-rex',
    );
    assert.equal(
      resolveTaxonIdFromParam('species_tyrannosaurus_rex', SEED_TAXA_BY_ID),
      'tyrannosaurus-rex',
    );
    assert.equal(resolveTaxonIdFromParam('root_luca', SEED_TAXA_BY_ID), 'luca');
    assert.equal(
      resolveTaxonIdFromParam('Denisovans', SEED_TAXA_BY_ID),
      'homo-denisova',
    );
    assert.equal(
      resolveTaxonIdFromParam('Brown-throated Three-toed Sloth', SEED_TAXA_BY_ID),
      'bradypus-variegatus',
    );
    assert.equal(
      resolveTaxonIdFromParam('Three-toed sloth', SEED_TAXA_BY_ID),
      'bradypodidae',
    );
    assert.equal(resolveTaxonIdFromParam('nonexistent_taxon_xyz', SEED_TAXA_BY_ID), null);

    // When a custom subset taxaById is provided, alias target must exist in taxaById
    const minimalRegistry: Record<string, TaxonNode> = {
      'homo-sapiens': SEED_TAXA_BY_ID['homo-sapiens']!,
    };
    assert.equal(
      resolveTaxonIdFromParam('species_homo_sapiens', minimalRegistry),
      'homo-sapiens',
    );
    assert.equal(
      resolveTaxonIdFromParam('species_tyrannosaurus_rex', minimalRegistry),
      null,
    );
  });

  test('parseUrlSearch handles all PwaRouteState fields, legacy ?clade= / ?view=, and ?mode= precedence', () => {
    const parsed = parseUrlSearch(
      '?mode=field-guide&clade=species_tyrannosaurus_rex&compare=species_homo_sapiens&sheet=compare&journey=water-to-land&step=3&age=66&period=Cretaceous&domain=animal&collection=milestones&lens=matrix&q=sloth',
      SEED_TAXA_BY_ID,
    );
    assert.equal(parsed.mode, 'field-guide');
    assert.equal(parsed.selectedTaxonId, 'tyrannosaurus-rex');
    assert.equal(parsed.compareTaxonId, 'homo-sapiens');
    assert.equal(parsed.activeSheet, 'compare');
    assert.equal(parsed.activeJourneyId, 'water-to-land');
    assert.equal(parsed.activeJourneyStep, 3);
    assert.equal(parsed.scrubbedAgeMa, 66);
    assert.equal(parsed.periodFilter, 'Cretaceous');
    assert.equal(parsed.domainFilter, 'ANIMAL');
    assert.equal(parsed.fieldGuideTab, 'milestones');
    assert.equal(parsed.fieldGuideLens, 'matrix');
    assert.equal('q' in parsed, false);

    // Legacy ?view= mappings
    assert.deepEqual(parseUrlSearch('?view=windows', SEED_TAXA_BY_ID), {
      mode: 'field-guide',
      fieldGuideLens: 'matrix',
    });
    assert.deepEqual(parseUrlSearch('?view=splits', SEED_TAXA_BY_ID), {
      mode: 'journeys',
    });
    assert.deepEqual(parseUrlSearch('?view=zoom', SEED_TAXA_BY_ID), {
      mode: 'explore',
    });

    // Explicit ?mode= takes precedence over legacy ?view=
    const modeWins = parseUrlSearch('?view=windows&mode=game', SEED_TAXA_BY_ID);
    assert.equal(modeWins.mode, 'game');
    assert.equal(modeWins.fieldGuideLens, undefined);

    // Case-insensitive ?period= normalization
    assert.equal(
      parseUrlSearch('?period=cretaceous', SEED_TAXA_BY_ID).periodFilter,
      'Cretaceous',
    );
    assert.equal(
      parseUrlSearch('?period=ordovician-silurian', SEED_TAXA_BY_ID).periodFilter,
      'Ordovician-Silurian',
    );
  });

  test('parseUrlSearch rejects invalid ages, negative/non-integer steps, and unknown sheets/modes', () => {
    const invalid = parseUrlSearch(
      '?mode=invalid&sheet=evil&step=-2&age=99999&period=FakeEra&domain=ALIEN&collection=bad&lens=3d',
      SEED_TAXA_BY_ID,
    );
    assert.deepEqual(invalid, {});
  });

  test('parseSearchQueryParam extracts ?q= cleanly without polluting PwaRouteState', () => {
    assert.equal(parseSearchQueryParam('?sheet=search&q=bradypus%20sloth'), 'bradypus sloth');
    assert.equal(parseSearchQueryParam('?sheet=search&q=%20%20'), null);
    assert.equal(parseSearchQueryParam('?sheet=search'), null);
  });

  test('round-trips full PwaRouteState through formatUrlSearch and urlStateCodec.parseUrlSearch', () => {
    const state: PwaRouteState = {
      mode: 'journeys',
      selectedTaxonId: 'tiktaalik-roseae',
      compareTaxonId: 'homo-sapiens',
      activeSheet: 'paleomap',
      activeJourneyId: 'water-to-land',
      activeJourneyStep: 4,
      scrubbedAgeMa: 375,
      periodFilter: 'Devonian',
      domainFilter: 'ANIMAL',
      fieldGuideTab: 'bookmarked',
      fieldGuideLens: 'matrix',
    };

    const formatted = urlStateCodec.formatUrlSearch(state);
    assert.ok(formatted.startsWith('?'));
    const roundTripped = urlStateCodec.parseUrlSearch(formatted, SEED_TAXA_BY_ID);
    assert.deepEqual(roundTripped, state);
  });

  test('resolveBackAction enforces sheet -> non-explore mode -> history trail -> noop priority', () => {
    assert.deepEqual(
      resolveBackAction('compare', 'journeys', ['luca', 'homo-sapiens']),
      { type: 'close-sheet', closedSheet: 'compare' },
    );
    assert.deepEqual(
      resolveBackAction(null, 'field-guide', ['luca', 'homo-sapiens']),
      { type: 'return-to-explore' },
    );
    assert.deepEqual(
      resolveBackAction(null, 'explore', ['luca', 'mammalia', 'homo-sapiens']),
      { type: 'pop-taxon-history', targetTaxonId: 'mammalia' },
    );
    assert.deepEqual(resolveBackAction(null, 'explore', ['homo-sapiens']), {
      type: 'noop',
    });
    assert.deepEqual(resolveBackAction(null, 'explore', []), { type: 'noop' });
  });

  test('getTaxonRepresentativeAgeMa and toCladeTemporalShape bridge TaxonNode to geochronology helpers', () => {
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;
    const luca = SEED_TAXA_BY_ID['luca']!;

    assert.equal(getTaxonRepresentativeAgeMa(human), 0);
    assert.ok(getTaxonRepresentativeAgeMa(trex) >= 66 && getTaxonRepresentativeAgeMa(trex) <= 68);
    assert.ok(getTaxonRepresentativeAgeMa(luca) >= 3800 && getTaxonRepresentativeAgeMa(luca) <= 4200);

    const trexClade = toCladeTemporalShape(trex);
    assert.equal(trexClade.extinct, true);
    assert.equal(getCladeGeologicalPeriod(trexClade), 'Cretaceous');
    const statusAt67 = getTaxonTemporalStatus(trexClade, {
      periodFilter: 'all',
      scrubbedAgeMa: 67,
    });
    assert.equal(statusAt67.status, 'extant');

    const statusAt0 = getTaxonTemporalStatus(trexClade, {
      periodFilter: 'all',
      scrubbedAgeMa: 0,
    });
    assert.equal(statusAt0.status, 'extinct');
  });

  test('getTaxonMapDefaultAgeMa snaps extinct taxa to extinction age and extant species to 0 Ma', () => {
    const trex = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;
    const human = SEED_TAXA_BY_ID['homo-sapiens']!;
    const luca = SEED_TAXA_BY_ID['luca']!;

    assert.equal(getTaxonMapDefaultAgeMa(trex), 66);
    assert.equal(getTaxonMapDefaultAgeMa(human), 0);
    assert.ok(getTaxonMapDefaultAgeMa(luca) >= 3800 && getTaxonMapDefaultAgeMa(luca) <= 4200);

    const australopithecus: TaxonNode = {
      ...trex,
      id: 'australopithecus-afarensis-test',
      isExtinct: true,
      stratigraphy: undefined,
      temporalRange: '3.9 – 2.9 Million Years Ago',
    };
    assert.equal(getTaxonMapDefaultAgeMa(australopithecus), 2.9);

    const sphenodon: TaxonNode = {
      ...human,
      id: 'sphenodon-test',
      rank: 'species',
      isExtinct: false,
      stratigraphy: undefined,
      temporalRange: '~25 Ma – Present',
    };
    assert.equal(getTaxonMapDefaultAgeMa(sphenodon), 0);
  });

  test('toCladeTemporalShape parses Million/Billion Years Ago and mixed Ma/BCE ranges accurately', () => {
    const base = SEED_TAXA_BY_ID['tyrannosaurus-rex']!;

    const australopithecus = toCladeTemporalShape({
      ...base,
      id: 'test-aust',
      isExtinct: true,
      stratigraphy: undefined,
      temporalRange: '3.9 – 2.9 Million Years Ago',
    });
    assert.equal(australopithecus.stratigraphy.earlyAgeMa, 3.9);
    assert.equal(australopithecus.stratigraphy.lateAgeMa, 2.9);

    const hadean = toCladeTemporalShape({
      ...base,
      id: 'test-hadean',
      isExtinct: false,
      stratigraphy: undefined,
      temporalRange: '~4.2 – 3.8 Billion Years Ago',
    });
    assert.equal(hadean.stratigraphy.earlyAgeMa, 4200);
    assert.equal(hadean.stratigraphy.lateAgeMa, 0);

    const mixedRange = toCladeTemporalShape({
      ...base,
      id: 'test-mixed',
      isExtinct: true,
      stratigraphy: undefined,
      temporalRange: '~23 Ma – 8,000 BCE',
    });
    assert.equal(mixedRange.stratigraphy.earlyAgeMa, 23);
    assert.equal(mixedRange.stratigraphy.lateAgeMa, 0.01);
    assert.equal(
      getTaxonTemporalStatus(mixedRange, { periodFilter: 'all', scrubbedAgeMa: 0 }).status,
      'extinct',
    );
  });
});
