import { describe, expect, test } from 'bun:test';

import { decodeLzma2 } from '../liblzma.ts';
import { FILTER_ARM64, FILTER_X86, liblzma, storedLzma2 } from './lzma.test-support.ts';

describe('decodeLzma2', () => {
  test('decodes a raw LZMA2 stream liblzma wrote', () => {
    const { raw, packed } = liblzma.text;

    expect(decodeLzma2(packed, raw.length)).toEqual(raw);
  });

  test('decodes a stream that sits inside a larger buffer', () => {
    const { raw, packed } = liblzma.text;
    const surrounded = new Uint8Array(packed.length + 9);
    surrounded.fill(0xff);
    surrounded.set(packed, 4);

    expect(decodeLzma2(surrounded.subarray(4, 4 + packed.length), raw.length)).toEqual(raw);
  });

  test('copies uncompressed chunks as they are', () => {
    const raw = new Uint8Array(Buffer.from('a'.repeat(70_000)));

    expect(decodeLzma2(storedLzma2(raw), raw.length)).toEqual(raw);
  });

  test('undoes the ARM64 branch filter liblzma applied', () => {
    const { raw, packed } = liblzma.arm64;

    expect(decodeLzma2(packed, raw.length)).not.toEqual(raw);
    expect(decodeLzma2(packed, raw.length, FILTER_ARM64)).toEqual(raw);
  });

  test('undoes the x86 branch filter liblzma applied', () => {
    const { raw, packed } = liblzma.x86;

    expect(decodeLzma2(packed, raw.length)).not.toEqual(raw);
    expect(decodeLzma2(packed, raw.length, FILTER_X86)).toEqual(raw);
  });

  test('refuses a filter liblzma does not know', () => {
    const { raw, packed } = liblzma.text;

    expect(() => decodeLzma2(packed, raw.length, 0x63)).toThrow(
      'properties of filter 99 returned LZMA_OPTIONS_ERROR',
    );
  });

  test('refuses a stream that holds fewer bytes than expected', () => {
    const { raw, packed } = liblzma.text;

    expect(() => decodeLzma2(packed, raw.length + 1)).toThrow(
      `stream holds ${raw.length} bytes, expected ${raw.length + 1}`,
    );
  });

  test('refuses a stream that holds more bytes than expected', () => {
    const { raw, packed } = liblzma.text;

    expect(() => decodeLzma2(packed, raw.length - 1)).toThrow('LZMA_BUF_ERROR');
  });

  test('refuses a stream cut short', () => {
    const { raw, packed } = liblzma.text;

    expect(() => decodeLzma2(packed.subarray(0, -20), raw.length)).toThrow('LZMA_DATA_ERROR');
  });

  test('refuses a stream without an end marker', () => {
    const raw = new Uint8Array(Buffer.from('abc'));

    expect(() => decodeLzma2(storedLzma2(raw).subarray(0, -1), raw.length)).toThrow(
      'LZMA_DATA_ERROR',
    );
  });

  test('refuses bytes after the end of the stream', () => {
    const { raw, packed } = liblzma.text;
    const trailing = new Uint8Array([...packed, 1, 2]);

    expect(() => decodeLzma2(trailing, raw.length)).toThrow('2 bytes follow the end of the stream');
  });
});
