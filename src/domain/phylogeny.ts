import { CANONICAL_CLADES } from '../data/canonicalSplits.ts';
import { VERNACULAR_SYNONYM_MAP } from '../services/scientificApiClient.ts';
import type { CladeNode, GeologicalPeriodFilter } from '../types/lineage.ts';
import { overlapsPeriod } from './geochronology.ts';

/**
 * Pure tree-traversal and search helpers over the clade registry.
 * Every function accepts an optional `registry` (defaulting to the live
 * `CANONICAL_CLADES`, which grows as PBDB taxa are grafted) so tests can
 * exercise them against small fixture trees.
 */

export type CladeRegistry = Readonly<Record<string, CladeNode>>;

/** Root-first ancestor chain ending with the clade itself. Cycle-safe. */
export function getAncestorChain(cladeId: string, registry: CladeRegistry = CANONICAL_CLADES): CladeNode[] {
  const chain: CladeNode[] = [];
  const visited = new Set<string>();
  let cursor: CladeNode | undefined = registry[cladeId];
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    chain.unshift(cursor);
    cursor = cursor.parentId ? registry[cursor.parentId] : undefined;
  }
  return chain;
}

export function getAncestorIds(cladeId: string, registry: CladeRegistry = CANONICAL_CLADES): string[] {
  return getAncestorChain(cladeId, registry).map((n) => n.id);
}

/**
 * Computes the Most Recent Common Ancestor (MRCA) between any two lineages in O(depth).
 */
export function computeMrca(
  cladeAId: string,
  cladeBId: string,
  registry: CladeRegistry = CANONICAL_CLADES,
): CladeNode | null {
  const chainA = getAncestorChain(cladeAId, registry);
  const setB = new Set(getAncestorIds(cladeBId, registry));
  let mrca: CladeNode | null = null;
  for (const node of chainA) {
    if (setB.has(node.id)) {
      mrca = node;
    }
  }
  return mrca;
}

export function getAllDescendants(
  cladeId: string,
  maxDepth = 12,
  registry: CladeRegistry = CANONICAL_CLADES,
): { node: CladeNode; depth: number }[] {
  const results: { node: CladeNode; depth: number }[] = [];
  const visited = new Set<string>([cladeId]);

  function walk(currentId: string, depth: number): void {
    if (depth > maxDepth) return;
    const current = registry[currentId];
    if (!current) return;
    for (const childId of current.childIds) {
      if (visited.has(childId)) continue;
      visited.add(childId);
      const childNode = registry[childId];
      if (childNode) {
        results.push({ node: childNode, depth });
        walk(childId, depth + 1);
      }
    }
  }

  walk(cladeId, 1);
  return results;
}

export interface NearNeighbors {
  immediateSisters: CladeNode[];
  nearCousins: { node: CladeNode; relationLabel: string }[];
}

export function getNearNeighbors(focal: CladeNode, registry: CladeRegistry = CANONICAL_CLADES): NearNeighbors {
  const immediateSisters = focal.sisterCladeIds
    .map((id) => registry[id])
    .filter((n): n is CladeNode => Boolean(n));

  const nearCousins: { node: CladeNode; relationLabel: string }[] = [];
  const seen = new Set<string>([focal.id, ...focal.sisterCladeIds]);

  const parent = focal.parentId ? registry[focal.parentId] : undefined;
  if (parent) {
    for (const auntId of parent.sisterCladeIds) {
      const aunt = registry[auntId];
      if (!aunt) continue;
      if (!seen.has(aunt.id)) {
        seen.add(aunt.id);
        nearCousins.push({
          node: aunt,
          relationLabel: `Sister ${aunt.rank} to ${parent.scientificName}`,
        });
      }
      for (const cousinId of aunt.childIds) {
        const cousin = registry[cousinId];
        if (cousin && !seen.has(cousin.id)) {
          seen.add(cousin.id);
          nearCousins.push({
            node: cousin,
            relationLabel: `Cousin ${cousin.rank} (via ${aunt.scientificName})`,
          });
        }
      }
    }

    const grandParent = parent.parentId ? registry[parent.parentId] : undefined;
    if (grandParent) {
      for (const grandAuntId of grandParent.sisterCladeIds) {
        const grandAunt = registry[grandAuntId];
        if (!grandAunt) continue;
        if (!seen.has(grandAunt.id)) {
          seen.add(grandAunt.id);
          nearCousins.push({
            node: grandAunt,
            relationLabel: `Sister ${grandAunt.rank} to ${grandParent.scientificName}`,
          });
        }
        for (const secondCousinId of grandAunt.childIds) {
          const secondCousin = registry[secondCousinId];
          if (secondCousin && !seen.has(secondCousin.id)) {
            seen.add(secondCousin.id);
            nearCousins.push({
              node: secondCousin,
              relationLabel: `Cousin ${secondCousin.rank} (in ${grandAunt.scientificName})`,
            });
          }
        }
      }
    }
  }

  return { immediateSisters, nearCousins };
}

export function matchesSearchQuery(node: CladeNode, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const mappedSynonym = VERNACULAR_SYNONYM_MAP[q]?.toLowerCase();
  return (
    node.scientificName.toLowerCase().includes(q) ||
    node.commonName.toLowerCase().includes(q) ||
    node.rank.toLowerCase().includes(q) ||
    node.stratigraphy.period.toLowerCase().includes(q) ||
    Boolean(mappedSynonym && node.scientificName.toLowerCase().includes(mappedSynonym))
  );
}

export interface TimeAndQueryFilter {
  periodFilter: GeologicalPeriodFilter;
  nameQuery: string;
}

/** Combined period-overlap + omni-search filter used by the Taxonomic Level Matrix. */
export function matchesTimeAndQueryFilters(node: CladeNode, filter: TimeAndQueryFilter): boolean {
  if (!overlapsPeriod(node, filter.periodFilter)) return false;
  if (filter.nameQuery.trim() && !matchesSearchQuery(node, filter.nameQuery)) return false;
  return true;
}
