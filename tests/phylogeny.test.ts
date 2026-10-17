import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  computeMrca,
  getAllDescendants,
  getAncestorChain,
  getNearNeighbors,
  matchesSearchQuery,
  matchesTimeAndQueryFilters,
} from '../src/domain/phylogeny.ts';
import { makeNode, makeRegistry } from './fixtures.ts';

/**
 *          root
 *            |
 *            a ─────── z (sister of a)
 *          /   \         \
 *         b     c         y
 *        / \     \
 *       d   e     f
 */
const tree = makeRegistry(
  { root: null, a: 'root', z: 'root', y: 'z', b: 'a', c: 'a', d: 'b', e: 'b', f: 'c' },
  [
    ['a', 'z'],
    ['b', 'c'],
    ['d', 'e'],
  ],
);
const ids = (nodes: { id: string }[]) => nodes.map((n) => n.id);

describe('getAncestorChain', () => {
  test('returns root-first chain ending at the clade', () => {
    assert.deepEqual(ids(getAncestorChain('d', tree)), ['root', 'a', 'b', 'd']);
  });

  test('unknown id yields empty chain', () => {
    assert.deepEqual(getAncestorChain('missing', tree), []);
  });

  test('terminates on parent cycles', () => {
    const cyclic = { x: makeNode('x', { parentId: 'y' }), y: makeNode('y', { parentId: 'x' }) };
    assert.deepEqual(ids(getAncestorChain('x', cyclic)), ['y', 'x']);
  });
});

describe('computeMrca', () => {
  test('finds the deepest shared ancestor', () => {
    assert.equal(computeMrca('d', 'e', tree)?.id, 'b');
    assert.equal(computeMrca('d', 'f', tree)?.id, 'a');
    assert.equal(computeMrca('d', 'y', tree)?.id, 'root');
  });

  test('is symmetric and reflexive', () => {
    assert.equal(computeMrca('f', 'd', tree)?.id, computeMrca('d', 'f', tree)?.id);
    assert.equal(computeMrca('d', 'd', tree)?.id, 'd');
    assert.equal(computeMrca('b', 'd', tree)?.id, 'b');
  });

  test('returns null when a clade is unknown', () => {
    assert.equal(computeMrca('d', 'missing', tree), null);
  });
});

describe('getAllDescendants', () => {
  test('walks depth-first with depth annotations', () => {
    const result = getAllDescendants('a', 12, tree).map(({ node, depth }) => `${node.id}@${depth}`);
    assert.deepEqual(result, ['b@1', 'd@2', 'e@2', 'c@1', 'f@2']);
  });

  test('respects maxDepth', () => {
    assert.deepEqual(ids(getAllDescendants('a', 1, tree).map((r) => r.node)), ['b', 'c']);
  });
});

describe('getNearNeighbors', () => {
  test('collects sisters, aunts, cousins, grand-aunts and second cousins', () => {
    const { immediateSisters, nearCousins } = getNearNeighbors(tree.d!, tree);
    assert.deepEqual(ids(immediateSisters), ['e']);
    assert.deepEqual(
      nearCousins.map((c) => c.node.id),
      ['c', 'f', 'z', 'y'],
    );
  });

  test('never includes the focal taxon or duplicates', () => {
    const { nearCousins } = getNearNeighbors(tree.b!, tree);
    const cousinIds = nearCousins.map((c) => c.node.id);
    assert.ok(!cousinIds.includes('b'));
    assert.equal(new Set(cousinIds).size, cousinIds.length);
  });
});

describe('search', () => {
  const rex = makeNode('rex', {
    scientificName: 'Tyrannosaurus rex',
    commonName: 'Tyrant lizard king',
    rank: 'species',
    extinct: true,
    stratigraphy: { period: 'Cretaceous', earlyAgeMa: 68, lateAgeMa: 66 },
  });

  test('matches scientific name, common name, rank and period case-insensitively', () => {
    for (const q of ['tyranno', 'LIZARD', 'species', 'cretaceous', '  ']) {
      assert.ok(matchesSearchQuery(rex, q), q);
    }
    assert.ok(!matchesSearchQuery(rex, 'falco'));
  });

  test('resolves vernacular synonyms', () => {
    assert.ok(matchesSearchQuery(rex, 'T-Rex'));
  });

  test('matchesTimeAndQueryFilters combines period overlap with query', () => {
    assert.ok(matchesTimeAndQueryFilters(rex, { periodFilter: 'Cretaceous', nameQuery: 'trex' }));
    assert.ok(!matchesTimeAndQueryFilters(rex, { periodFilter: 'Jurassic', nameQuery: '' }));
    assert.ok(!matchesTimeAndQueryFilters(rex, { periodFilter: 'all', nameQuery: 'falco' }));
  });
});
