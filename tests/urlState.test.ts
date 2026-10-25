import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { registerExtendedTaxa } from '../src/data/extendedTaxa.ts';
import {
  formatExplorerUrlSearch,
  parseExplorerUrlSearch,
  resolveCladeIdFromParam,
} from '../src/domain/urlState.ts';

registerExtendedTaxa();

describe('URL Deep-Linking & History State Domain Helpers', () => {
  test('resolves clade IDs by exact ID, scientific name, or vernacular synonym', () => {
    assert.equal(resolveCladeIdFromParam('species_tyrannosaurus_rex'), 'species_tyrannosaurus_rex');
    assert.equal(resolveCladeIdFromParam('Tyrannosaurus rex'), 'species_tyrannosaurus_rex');
    assert.equal(resolveCladeIdFromParam('Denisovans'), 'species_homo_denisova');
    assert.equal(resolveCladeIdFromParam('nonexistent_taxon_xyz'), null);
  });

  test('parses URL search params and derives representative age and period when omitted', () => {
    const parsed = parseExplorerUrlSearch('?taxon=root_luca&view=windows');
    assert.equal(parsed.selectedCladeId, 'root_luca');
    assert.equal(parsed.activeView, 'windows');
    assert.equal(parsed.scrubbedAgeMa, 4200);
    assert.equal(parsed.periodFilter, 'Precambrian');
  });

  test('parses explicit age, period=all, split, and compare parameters', () => {
    const parsed = parseExplorerUrlSearch(
      '?taxon=species_homo_sapiens&view=splits&age=252&period=all&split=split_dinosauria&compare=species_homo_neanderthalensis',
    );
    assert.equal(parsed.selectedCladeId, 'species_homo_sapiens');
    assert.equal(parsed.activeView, 'splits');
    assert.equal(parsed.scrubbedAgeMa, 252);
    assert.equal(parsed.periodFilter, 'all');
    assert.equal(parsed.activeSplitId, 'split_dinosauria');
    assert.equal(parsed.compareCladeId, 'species_homo_neanderthalensis');
  });

  test('round-trips DeepLinkState through formatExplorerUrlSearch and parseExplorerUrlSearch', () => {
    const query = formatExplorerUrlSearch({
      selectedCladeId: 'genus_paradoxides',
      activeView: 'windows',
      scrubbedAgeMa: 508,
      periodFilter: 'Cambrian',
      activeSplitId: 'split_amniota',
      compareCladeId: 'species_homo_sapiens',
    });
    assert.equal(
      query,
      '?taxon=genus_paradoxides&view=windows&age=508&compare=species_homo_sapiens',
    );
    const roundTripped = parseExplorerUrlSearch(query);
    assert.equal(roundTripped.selectedCladeId, 'genus_paradoxides');
    assert.equal(roundTripped.activeView, 'windows');
    assert.equal(roundTripped.scrubbedAgeMa, 508);
    assert.equal(roundTripped.periodFilter, 'Cambrian');
    assert.equal(roundTripped.compareCladeId, 'species_homo_sapiens');
  });
});
