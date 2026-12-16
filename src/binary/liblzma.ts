import { dlopen, FFIType, ptr } from 'bun:ffi';

const LIBRARY = process.platform === 'darwin' ? '/usr/lib/liblzma.dylib' : 'liblzma.so.5';

const FILTER_LZMA2 = 0x21;
export const FILTER_NONE = 0x00;
const FILTER_END = 2n ** 64n - 1n;
const FILTER_BYTES = 16;
const CHAIN_MAX = 2;

const LZMA_OK = 0;
const RETURN_NAMES = [
  'LZMA_OK',
  'LZMA_STREAM_END',
  'LZMA_NO_CHECK',
  'LZMA_UNSUPPORTED_CHECK',
  'LZMA_GET_CHECK',
  'LZMA_MEM_ERROR',
  'LZMA_MEMLIMIT_ERROR',
  'LZMA_FORMAT_ERROR',
  'LZMA_OPTIONS_ERROR',
  'LZMA_DATA_ERROR',
  'LZMA_BUF_ERROR',
  'LZMA_PROG_ERROR',
];

const SYMBOLS = {
  lzma_properties_decode: {
    args: [FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.u64],
    returns: FFIType.i32,
  },
  lzma_raw_buffer_decode: {
    args: [
      FFIType.ptr,
      FFIType.ptr,
      FFIType.ptr,
      FFIType.ptr,
      FFIType.u64,
      FFIType.ptr,
      FFIType.ptr,
      FFIType.u64,
    ],
    returns: FFIType.i32,
  },
  lzma_filters_free: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.void },
} as const;

type Symbols = ReturnType<typeof dlopen<typeof SYMBOLS>>['symbols'];

let loaded: Symbols | undefined;

function symbols(): Symbols {
  loaded ??= dlopen(LIBRARY, SYMBOLS).symbols;
  return loaded;
}

function failure(step: string, code: number): Error {
  return new Error(`LZMA2: ${step} returned ${RETURN_NAMES[code] ?? code}`);
}

function dictionaryProperty(size: number): number {
  let property = 0;
  while (property < 40 && (2 + (property % 2)) * 2 ** (Math.floor(property / 2) + 11) < size) {
    property += 1;
  }
  return property;
}

function decodeProperties(chain: Uint8Array, index: number, properties: Uint8Array | null): void {
  const { lzma_properties_decode } = symbols();
  const code = lzma_properties_decode(
    ptr(chain, index * FILTER_BYTES),
    null,
    properties,
    properties?.length ?? 0,
  );
  if (code !== LZMA_OK) {
    const id = new DataView(chain.buffer).getBigUint64(index * FILTER_BYTES, true);
    throw failure(`properties of filter ${id}`, code);
  }
}

export function decodeLzma2(input: Uint8Array, size: number, filter = FILTER_NONE): Uint8Array {
  const { lzma_raw_buffer_decode, lzma_filters_free } = symbols();
  const chain = new Uint8Array(new ArrayBuffer((CHAIN_MAX + 1) * FILTER_BYTES));
  const view = new DataView(chain.buffer);
  const ids = filter === FILTER_NONE ? [FILTER_LZMA2] : [filter, FILTER_LZMA2];
  for (const [index, id] of ids.entries()) {
    view.setBigUint64(index * FILTER_BYTES, BigInt(id), true);
  }
  view.setBigUint64(ids.length * FILTER_BYTES, FILTER_END, true);
  const positions = new BigUint64Array(2);
  const out = new Uint8Array(size);
  try {
    if (filter !== FILTER_NONE) {
      decodeProperties(chain, 0, null);
    }
    decodeProperties(chain, ids.length - 1, new Uint8Array([dictionaryProperty(size)]));
    const code = lzma_raw_buffer_decode(
      chain,
      null,
      input,
      ptr(positions, 0),
      input.length,
      out,
      ptr(positions, 8),
      size,
    );
    if (code !== LZMA_OK) {
      throw failure('decoding', code);
    }
  } finally {
    lzma_filters_free(chain, null);
  }
  const [read = 0n, written = 0n] = positions;
  if (written !== BigInt(size)) {
    throw new Error(`LZMA2: stream holds ${written} bytes, expected ${size}`);
  }
  if (read !== BigInt(input.length)) {
    throw new Error(`LZMA2: ${BigInt(input.length) - read} bytes follow the end of the stream`);
  }
  return out;
}
