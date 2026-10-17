import type { CladeNode, StratigraphicInterval } from '../src/types/lineage.ts';

/**
 * Builds a minimal, valid `CladeNode` for unit tests. Only override what the
 * test cares about; everything else gets inert defaults.
 */
export function makeNode(
  id: string,
  overrides: Partial<Omit<CladeNode, 'stratigraphy'>> & { stratigraphy?: Partial<StratigraphicInterval> } = {},
): CladeNode {
  const { stratigraphy, ...rest } = overrides;
  return {
    id,
    scientificName: id,
    commonName: id,
    rank: 'clade',
    parentId: null,
    sisterCladeIds: [],
    childIds: [],
    extinct: false,
    diagnosticTraits: [],
    diet: 'varied',
    paleogeographySummary: '',
    ...rest,
    stratigraphy: {
      era: 'Mesozoic',
      period: 'Cretaceous',
      epoch: '',
      stage: '',
      earlyAgeMa: 100,
      lateAgeMa: 0,
      icsColorHex: '#000000',
      ...stratigraphy,
    },
  };
}

/**
 * Builds a registry from parent links, auto-populating `childIds`.
 * `sisters` pairs are wired symmetrically.
 */
export function makeRegistry(
  parents: Record<string, string | null>,
  sisters: [string, string][] = [],
): Record<string, CladeNode> {
  const registry: Record<string, CladeNode> = {};
  for (const [id, parentId] of Object.entries(parents)) {
    registry[id] = makeNode(id, { parentId });
  }
  for (const node of Object.values(registry)) {
    if (node.parentId) registry[node.parentId]?.childIds.push(node.id);
  }
  for (const [a, b] of sisters) {
    registry[a]?.sisterCladeIds.push(b);
    registry[b]?.sisterCladeIds.push(a);
  }
  return registry;
}
