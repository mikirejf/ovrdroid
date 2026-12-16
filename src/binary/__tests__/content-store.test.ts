import { describe, expect, test } from 'bun:test';

import { openContentStore } from '../content-store.ts';
import {
  FILTER_ARM64,
  FILTER_X86,
  liblzma,
  sample,
  storedLzma2,
  storeOf,
} from './lzma.test-support.ts';

const plainBlock = { packed: storedLzma2(sample), size: sample.length };

function text(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('latin1');
}

describe('openContentStore', () => {
  test('reads entries out of a compressed block', () => {
    const { raw, packed } = liblzma.text;
    const store = openContentStore(
      storeOf(
        [{ packed, size: raw.length }],
        [
          { block: 0, offset: 0, length: 18 },
          { block: 0, offset: 18, length: 41 },
        ],
      ),
    );

    expect(text(store.read(0, 18))).toBe('// @bun @bytecode\n');
    expect(text(store.read(1, 41))).toBe('var mod0=require("./chunk-00.js");var mod');
  });

  test('undoes the branch filter a block names', () => {
    const store = openContentStore(
      storeOf(
        [
          { packed: liblzma.arm64.packed, size: liblzma.arm64.raw.length, filter: FILTER_ARM64 },
          { packed: liblzma.x86.packed, size: liblzma.x86.raw.length, filter: FILTER_X86 },
        ],
        [
          { block: 0, offset: 0, length: liblzma.arm64.raw.length },
          { block: 1, offset: 0, length: liblzma.x86.raw.length },
        ],
      ),
    );

    expect(store.read(0, liblzma.arm64.raw.length)).toEqual(liblzma.arm64.raw);
    expect(store.read(1, liblzma.x86.raw.length)).toEqual(liblzma.x86.raw);
  });

  test('returns an empty entry without decoding its block', () => {
    const broken = { packed: new Uint8Array([0xff]), size: 4 };
    const store = openContentStore(storeOf([broken], [{ block: 0, offset: 4, length: 0 }]));

    expect(store.read(0, 0)).toEqual(new Uint8Array(0));
  });

  test('refuses an entry whose length disagrees with the module table', () => {
    const store = openContentStore(storeOf([plainBlock], [{ block: 0, offset: 0, length: 10 }]));

    expect(() => store.read(0, 11)).toThrow(
      'content store entry 0 holds 10 bytes, the module table says 11',
    );
  });

  test('refuses an entry it does not have', () => {
    const store = openContentStore(storeOf([plainBlock], []));

    expect(() => store.read(0, 1)).toThrow('content store has no entry 0');
  });

  test('refuses an entry that runs past its block', () => {
    const store = openContentStore(
      storeOf([plainBlock], [{ block: 0, offset: sample.length - 1, length: 2 }]),
    );

    expect(() => store.read(0, 2)).toThrow('content store entry 0 runs past the end of block 0');
  });

  test('refuses a block in a codec it does not know', () => {
    const store = openContentStore(
      storeOf([{ ...plainBlock, codec: 3 }], [{ block: 0, offset: 0, length: 1 }]),
    );

    expect(() => store.read(0, 1)).toThrow('content store block 0 uses unknown codec 3');
  });

  test('refuses a block behind a filter it does not know', () => {
    const store = openContentStore(
      storeOf([{ ...plainBlock, filter: 0x07 }], [{ block: 0, offset: 0, length: 1 }]),
    );

    expect(() => store.read(0, 1)).toThrow('content store block 0 uses unknown filter 7');
  });

  test('refuses a block that needs a preset dictionary', () => {
    const store = openContentStore(
      storeOf([plainBlock, { ...plainBlock, dictionary: 0 }], [{ block: 1, offset: 0, length: 1 }]),
    );

    expect(() => store.read(0, 1)).toThrow(
      'content store block 1 needs a preset dictionary, which is not supported',
    );
  });

  test('refuses bytes that do not start with the store magic', () => {
    const bytes = storeOf([plainBlock], []);
    bytes[3] = 0x33;

    expect(() => openContentStore(bytes)).toThrow('content store starts with "BGV3", not BGV2');
  });

  test('refuses a store whose tables do not account for its length', () => {
    const bytes = storeOf([plainBlock], []);

    expect(() => openContentStore(bytes.subarray(0, -1))).toThrow(
      `content store holds ${bytes.length - 1} bytes, its tables account for ${bytes.length}`,
    );
  });

  test('refuses a header value it does not know', () => {
    const bytes = storeOf([plainBlock], []);
    bytes[12] = 1;

    expect(() => openContentStore(bytes)).toThrow('content store header carries unknown value 1');
  });
});
