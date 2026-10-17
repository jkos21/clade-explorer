import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { getPaleogeographyEraData } from '../src/views/paleoOutlines.ts';

describe('Paleogeography high-fidelity continent outlines', () => {
  test('returns valid era data for Modern / Cenozoic (0–66 Ma)', () => {
    const modern = getPaleogeographyEraData(0);
    assert.equal(modern.epochLabel, 'Modern Continents');
    assert.ok(modern.configurationName.includes('Modern Cenozoic'));
    assert.ok(modern.svgContent.includes('North America'));
    assert.ok(modern.svgContent.includes('South America'));
    assert.ok(modern.svgContent.includes('Africa'));
    assert.ok(modern.svgContent.includes('Eurasia'));
    assert.ok(modern.svgContent.includes('Australia'));
    assert.ok(modern.svgContent.includes('Antarctica'));
    assert.ok(modern.svgContent.includes('Greenland'));
    assert.ok(modern.svgContent.includes('India'));

    const neogene = getPaleogeographyEraData(20);
    assert.equal(neogene.epochLabel, 'Modern Continents');
  });

  test('returns valid era data for Cretaceous (66–145 Ma)', () => {
    const cretaceous = getPaleogeographyEraData(67);
    assert.equal(cretaceous.epochLabel, 'Cretaceous Seaways');
    assert.ok(cretaceous.svgContent.includes('Laramidia'));
    assert.ok(cretaceous.svgContent.includes('Appalachia'));
    assert.ok(cretaceous.svgContent.includes('Western Interior Seaway'));
    assert.ok(cretaceous.svgContent.includes('South Atlantic'));
    assert.ok(cretaceous.svgContent.includes('India (Drifting)'));
  });

  test('returns valid era data for Jurassic & Triassic (145–252 Ma)', () => {
    const jurassic = getPaleogeographyEraData(150);
    assert.equal(jurassic.epochLabel, 'Laurasia & Gondwana');
    assert.ok(jurassic.svgContent.includes('LAURASIA SUPERCONTINENT'));
    assert.ok(jurassic.svgContent.includes('GONDWANA SUPERCONTINENT'));
    assert.ok(jurassic.svgContent.includes('Tethys'));

    const triassic = getPaleogeographyEraData(220);
    assert.equal(triassic.epochLabel, 'Laurasia & Gondwana');
  });

  test('returns valid era data for Late Paleozoic Pangaea (252–541 Ma)', () => {
    const permian = getPaleogeographyEraData(270);
    assert.equal(permian.epochLabel, 'Pangaea Supercontinent');
    assert.ok(permian.svgContent.includes('PANGAEA SUPERCONTINENT'));
    assert.ok(permian.svgContent.includes('PANTHALASSA SUPEROCEAN'));
    assert.ok(permian.svgContent.includes('Paleo-Tethys'));

    const cambrian = getPaleogeographyEraData(508);
    assert.equal(cambrian.epochLabel, 'Pangaea Supercontinent');
  });

  test('returns valid era data for Precambrian (541–4,200 Ma)', () => {
    const precambrian = getPaleogeographyEraData(1000);
    assert.equal(precambrian.epochLabel, 'Precambrian Cratons');
    assert.ok(precambrian.svgContent.includes('RODINIA / PANNOTIA SUPERCONTINENT'));
    assert.ok(precambrian.svgContent.includes('Mirovia'));
    assert.ok(precambrian.svgContent.includes('Laurentia Craton'));

    const luca = getPaleogeographyEraData(4200);
    assert.equal(luca.epochLabel, 'Precambrian Cratons');
  });

  test('all era SVGs contain valid path coordinates without NaN or undefined', () => {
    const testAges = [0, 15, 65, 67, 100, 145, 150, 200, 252, 300, 540, 542, 1000, 4200];
    for (const age of testAges) {
      const data = getPaleogeographyEraData(age);
      assert.ok(data.svgContent.length > 500, `Expected rich SVG for age ${age}`);
      assert.ok(!data.svgContent.includes('NaN'), `SVG for age ${age} contains NaN`);
      assert.ok(!data.svgContent.includes('undefined'), `SVG for age ${age} contains undefined`);
      assert.ok(!data.svgContent.includes('null'), `SVG for age ${age} contains null`);
    }
  });
});
