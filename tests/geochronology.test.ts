import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  MAX_AGE_MA,
  PERIOD_BOUNDS,
  ageMaToGeologicalPeriod,
  ageMaToSlider,
  getCladeGeologicalPeriod,
  getTaxonTemporalStatus,
  overlapsPeriod,
  sliderToAgeMa,
} from '../src/domain/geochronology.ts';
import { makeNode } from './fixtures.ts';

describe('timeline slider scale (4,200 Ma left → 0 Ma right)', () => {
  test('endpoints map to 0 and 1000', () => {
    assert.equal(ageMaToSlider(MAX_AGE_MA), 0);
    assert.equal(ageMaToSlider(0), 1000);
    assert.equal(sliderToAgeMa(0), MAX_AGE_MA);
    assert.equal(sliderToAgeMa(1000), 0);
  });

  test('out-of-range inputs are clamped', () => {
    assert.equal(ageMaToSlider(99_999), 0);
    assert.equal(ageMaToSlider(-5), 1000);
    assert.equal(sliderToAgeMa(-50), MAX_AGE_MA);
    assert.equal(sliderToAgeMa(2000), 0);
  });

  test('age decreases monotonically as the slider moves right', () => {
    let previous = Infinity;
    for (let s = 0; s <= 1000; s += 1) {
      const age = sliderToAgeMa(s);
      assert.ok(age <= previous, `slider ${s} → ${age} Ma should be ≤ ${previous} Ma`);
      previous = age;
    }
  });

  test('key boundaries round-trip within 2% of their age', () => {
    for (const ageMa of [541, 251.9, 201.4, 145, 66, 23]) {
      const roundTripped = sliderToAgeMa(ageMaToSlider(ageMa));
      assert.ok(Math.abs(roundTripped - ageMa) / ageMa < 0.02, `${ageMa} Ma → ${roundTripped} Ma`);
    }
  });
});

describe('geological periods', () => {
  const periods = Object.entries(PERIOD_BOUNDS).filter(([p]) => p !== 'all');

  test('PERIOD_BOUNDS are contiguous from 4,200 Ma to 0 Ma', () => {
    assert.equal(periods[0]?.[1][0], MAX_AGE_MA);
    assert.equal(periods.at(-1)?.[1][1], 0);
    for (let i = 1; i < periods.length; i += 1) {
      assert.equal(periods[i]![1][0], periods[i - 1]![1][1], `${periods[i]![0]} must start where ${periods[i - 1]![0]} ends`);
    }
  });

  test('ageMaToGeologicalPeriod agrees with PERIOD_BOUNDS for each period midpoint', () => {
    for (const [period, [start, end]] of periods) {
      assert.equal(ageMaToGeologicalPeriod((start + end) / 2), period);
    }
  });

  test('boundary ages belong to the younger period', () => {
    assert.equal(ageMaToGeologicalPeriod(66.0), 'Paleogene-Neogene');
    assert.equal(ageMaToGeologicalPeriod(251.9), 'Triassic');
    assert.equal(ageMaToGeologicalPeriod(541), 'Cambrian');
  });

  test('getCladeGeologicalPeriod normalizes epoch/eon names', () => {
    const cases: [string, string][] = [
      ['Cretaceous', 'Cretaceous'],
      ['Archean', 'Precambrian'],
      ['Ediacaran', 'Precambrian'],
      ['Silurian', 'Ordovician-Silurian'],
      ['Miocene', 'Paleogene-Neogene'],
      ['Pleistocene', 'Quaternary-Modern'],
    ];
    for (const [raw, expected] of cases) {
      const node = makeNode('n', { extinct: true, stratigraphy: { period: raw, earlyAgeMa: 1, lateAgeMa: 0.5 } });
      assert.equal(getCladeGeologicalPeriod(node), expected, raw);
    }
  });

  test('getCladeGeologicalPeriod falls back to representative age for unknown labels', () => {
    const node = makeNode('n', { extinct: true, stratigraphy: { period: 'Late Triassic', earlyAgeMa: 230, lateAgeMa: 210 } });
    assert.equal(getCladeGeologicalPeriod(node), 'Triassic');
  });

  test('overlapsPeriod', () => {
    const rex = makeNode('rex', { extinct: true, stratigraphy: { earlyAgeMa: 68, lateAgeMa: 66 } });
    assert.equal(overlapsPeriod(rex, 'all'), true);
    assert.equal(overlapsPeriod(rex, 'Cretaceous'), true);
    assert.equal(overlapsPeriod(rex, 'Jurassic'), false);
    assert.equal(overlapsPeriod(rex, 'Paleogene-Neogene'), false);
  });
});

describe('getTaxonTemporalStatus', () => {
  const rex = makeNode('rex', { extinct: true, stratigraphy: { earlyAgeMa: 68, lateAgeMa: 66 } });
  const sapiens = makeNode('sapiens', { extinct: false, stratigraphy: { earlyAgeMa: 0.3, lateAgeMa: 0 } });

  test('period filter: LIVE / PRE / EXT', () => {
    assert.equal(getTaxonTemporalStatus(rex, { periodFilter: 'Cretaceous', scrubbedAgeMa: 0 }).status, 'extant');
    assert.equal(getTaxonTemporalStatus(rex, { periodFilter: 'Jurassic', scrubbedAgeMa: 0 }).status, 'unoriginated');
    assert.equal(getTaxonTemporalStatus(rex, { periodFilter: 'Paleogene-Neogene', scrubbedAgeMa: 0 }).status, 'extinct');
    assert.equal(getTaxonTemporalStatus(rex, { periodFilter: 'Quaternary-Modern', scrubbedAgeMa: 0 }).status, 'extinct');
  });

  test('scrubbed horizon (period = all): LIVE / PRE / EXT', () => {
    assert.equal(getTaxonTemporalStatus(rex, { periodFilter: 'all', scrubbedAgeMa: 67 }).status, 'extant');
    assert.equal(getTaxonTemporalStatus(rex, { periodFilter: 'all', scrubbedAgeMa: 100 }).status, 'unoriginated');
    assert.equal(getTaxonTemporalStatus(rex, { periodFilter: 'all', scrubbedAgeMa: 10 }).status, 'extinct');
  });

  test('extant modern taxa are LIVE at 0 Ma; extinct taxa are always EXT at 0 Ma', () => {
    assert.equal(getTaxonTemporalStatus(sapiens, { periodFilter: 'all', scrubbedAgeMa: 0 }).status, 'extant');
    const recentlyExtinct = makeNode('dodo', { extinct: true, stratigraphy: { earlyAgeMa: 1, lateAgeMa: 0 } });
    assert.equal(getTaxonTemporalStatus(recentlyExtinct, { periodFilter: 'all', scrubbedAgeMa: 0 }).status, 'extinct');
    const zeroLadExtinct = makeNode('megatherium', { extinct: true, stratigraphy: { earlyAgeMa: 5, lateAgeMa: 0.01 } });
    assert.equal(getTaxonTemporalStatus(zeroLadExtinct, { periodFilter: 'all', scrubbedAgeMa: 0 }).status, 'extinct');
    assert.equal(getTaxonTemporalStatus(zeroLadExtinct, { periodFilter: 'all', scrubbedAgeMa: 0 }).shortBadge, '† EXT');
  });

  test('short badges match AGENTS.md contract', () => {
    const badge = (periodFilter: 'Cretaceous' | 'Jurassic' | 'Quaternary-Modern') =>
      getTaxonTemporalStatus(rex, { periodFilter, scrubbedAgeMa: 0 }).shortBadge;
    assert.equal(badge('Cretaceous'), '● LIVE');
    assert.equal(badge('Jurassic'), '⏳ PRE');
    assert.equal(badge('Quaternary-Modern'), '† EXT');
  });
});
