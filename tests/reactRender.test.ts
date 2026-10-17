import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CANONICAL_CLADES } from '../src/data/canonicalSplits.ts';
import { registerExtendedTaxa } from '../src/data/extendedTaxa.ts';
import { getSourceBadgeText, getImgClassForThumb } from '../src/views/taxonThumb.ts';

registerExtendedTaxa();

describe('React component & thumbnail helper invariants', () => {
  test('renders React elements via react-dom/server and validates canonical focal taxon', () => {
    const trex = CANONICAL_CLADES['species_tyrannosaurus_rex'];
    assert.ok(trex, 'Expected T. rex in CANONICAL_CLADES');

    const html = renderToStaticMarkup(
      createElement(
        'div',
        { className: 'app-shell' },
        createElement('h2', null, createElement('em', null, trex.scientificName)),
      ),
    );
    assert.ok(html.includes('class="app-shell"'));
    assert.ok(html.includes('<em>Tyrannosaurus rex</em>'));
  });

  test('thumbnail helpers return expected classes and badges across sources', () => {
    assert.equal(
      getSourceBadgeText({
        imageUrl: 'data:image/svg+xml;utf8,<svg></svg>',
        source: 'WikimediaCommons',
        license: 'CC-BY-SA',
        attribution: 'Test',
      }),
      'CC/Wiki',
    );
    assert.equal(
      getSourceBadgeText({
        imageUrl: 'data:image/svg+xml;utf8,<svg></svg>',
        source: 'PhyloPic',
        license: 'CC0',
        attribution: 'Test',
      }),
      'PhyloPic',
    );
    assert.equal(
      getImgClassForThumb({
        imageUrl: 'data:image/svg+xml;utf8,<svg></svg>',
        source: 'CuratedSilhouette',
        license: 'CC0',
        attribution: 'Test',
        isSilhouette: true,
      }),
      'taxon-thumb-img is-silhouette',
    );
  });
});
