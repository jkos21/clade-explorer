import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import {
  pingFeature,
  resetSeenFeaturesForTests,
} from '../src/services/featurePing.ts';

describe('pingFeature', () => {
  beforeEach(() => {
    resetSeenFeaturesForTests();
  });

  test('fires cookieless first-party low-priority GET pings for valid top-level slugs', () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    const validSlugs = ['explore', 'journeys', 'game', 'field-guide', 'paleomap'];
    for (const slug of validSlugs) {
      assert.equal(pingFeature(slug, mockFetch), true, `Expected true for ${slug}`);
    }

    assert.equal(calls.length, validSlugs.length);
    for (let i = 0; i < validSlugs.length; i += 1) {
      assert.equal(calls[i]!.url, `/_feature/${validSlugs[i]}`);
      assert.equal(calls[i]!.init?.method, 'GET');
      assert.equal(calls[i]!.init?.keepalive, true);
      assert.equal(calls[i]!.init?.cache, 'no-store');
      assert.equal(
        (calls[i]!.init as Record<string, unknown> | undefined)?.priority,
        'low',
      );
    }
  });

  test('deduplicates repeated slugs in memory until reset', () => {
    let callCount = 0;
    const mockFetch = (async () => {
      callCount += 1;
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    assert.equal(pingFeature('paleomap', mockFetch), true);
    assert.equal(pingFeature('paleomap', mockFetch), false);
    assert.equal(pingFeature('paleomap', mockFetch), false);
    assert.equal(callCount, 1);

    resetSeenFeaturesForTests();
    assert.equal(pingFeature('paleomap', mockFetch), true);
    assert.equal(callCount, 2);
  });

  test('rejects invalid slugs without calling fetch', () => {
    let callCount = 0;
    const mockFetch = (async () => {
      callCount += 1;
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    const invalidSlugs = [
      '',
      'Explore',
      '-leading-dash',
      '_leading-underscore',
      'bad/slug',
      '../etc',
      'has space',
      'has?query=1',
      'has#hash',
      'a'.repeat(65),
    ];

    for (const slug of invalidSlugs) {
      assert.equal(pingFeature(slug, mockFetch), false, `Expected false for ${JSON.stringify(slug)}`);
    }
    assert.equal(callCount, 0);
  });

  test('handles sync throws and async rejections silently', async () => {
    const throwingFetch = (() => {
      throw new Error('network down sync');
    }) as typeof fetch;

    assert.equal(pingFeature('explore', throwingFetch), false);

    const rejectingFetch = (async () => {
      throw new Error('network down async');
    }) as typeof fetch;

    assert.equal(pingFeature('journeys', rejectingFetch), true);
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

  test('returns false when fetch is unavailable', () => {
    const originalFetch = globalThis.fetch;
    try {
      (globalThis as { fetch?: typeof fetch }).fetch = undefined;
      assert.equal(pingFeature('game'), false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
