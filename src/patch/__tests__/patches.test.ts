import { describe, expect, test } from 'bun:test';

import { BUILD_FLAGS } from '../../binary/build-flags.ts';
import type { Patch } from '../patches.ts';
import { findMarker, markerDigest, markerStatement, patches } from '../patches.ts';

describe('patches', () => {
  test('every find string is unique across the patch list', () => {
    const seen = new Set(patches.map((patch) => patch.find));
    expect(seen.size).toBe(patches.length);
  });
});

describe('markerDigest', () => {
  test('changes when a replacement changes', () => {
    const one: readonly Patch[] = [{ name: 'a', find: 'x', replace: 'y' }];
    const two: readonly Patch[] = [{ name: 'a', find: 'x', replace: 'z' }];
    expect(markerDigest(one, BUILD_FLAGS)).not.toBe(markerDigest(two, BUILD_FLAGS));
  });

  test('changes when an until changes', () => {
    const one: readonly Patch[] = [{ name: 'a', find: 'x', until: 'y', replace: 'z' }];
    const two: readonly Patch[] = [{ name: 'a', find: 'x', until: 'w', replace: 'z' }];
    expect(markerDigest(one, BUILD_FLAGS)).not.toBe(markerDigest(two, BUILD_FLAGS));
  });
});

describe('markerDigest build flags', () => {
  const list: readonly Patch[] = [{ name: 'a', find: 'x', replace: 'y' }];

  test('changes when a build flag is added, removed or changed', () => {
    const base = markerDigest(list, ['--compile']);

    expect(markerDigest(list, ['--compile', '--minify'])).not.toBe(base);
    expect(markerDigest(list, [])).not.toBe(base);
    expect(markerDigest(list, ['--compile=other'])).not.toBe(base);
  });
});

describe('markerStatement', () => {
  test('is a complete statement carrying the digest', () => {
    expect(markerStatement(patches, BUILD_FLAGS)).toBe(
      `globalThis.__ovrdroid="${markerDigest(patches, BUILD_FLAGS)}";\n`,
    );
  });
});

describe('findMarker', () => {
  test('reads the digest out of a marker statement', () => {
    expect(findMarker(`a=1;${markerStatement(patches, BUILD_FLAGS)}`)).toBe(
      markerDigest(patches, BUILD_FLAGS),
    );
  });
});
