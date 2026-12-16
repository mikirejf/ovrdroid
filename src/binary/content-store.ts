import { decodeLzma2, FILTER_NONE } from './liblzma.ts';

const MAGIC = 'BGV2';
const HEADER_SIZE = 16;
const BLOCK_SIZE = 16;
const ENTRY_SIZE = 12;
const CODEC_LZMA2 = 2;

const FILTER_X86 = 0x04;
const FILTER_ARM64 = 0x0a;
const FILTERS = new Set([FILTER_NONE, FILTER_X86, FILTER_ARM64]);

interface Block {
  start: number;
  packed: number;
  size: number;
  codec: number;
  filter: number;
  hasDictionary: boolean;
}

interface Entry {
  block: number;
  offset: number;
  length: number;
}

export interface ContentStore {
  read: (index: number, length: number) => Uint8Array;
}

function blocksOf(view: DataView, count: number): Block[] {
  return Array.from({ length: count }, (_, index) => {
    const at = HEADER_SIZE + index * BLOCK_SIZE;
    return {
      start: view.getUint32(at, true),
      packed: view.getUint32(at + 4, true),
      size: view.getUint32(at + 8, true),
      codec: view.getUint8(at + 12),
      filter: view.getUint8(at + 13),
      hasDictionary: view.getUint16(at + 14, true) !== 0,
    };
  });
}

function entriesOf(view: DataView, from: number, count: number): Entry[] {
  return Array.from({ length: count }, (_, index) => {
    const at = from + index * ENTRY_SIZE;
    return {
      block: view.getUint32(at, true),
      offset: view.getUint32(at + 4, true),
      length: view.getUint32(at + 8, true),
    };
  });
}

export function openContentStore(bytes: Uint8Array): ContentStore {
  const magic = Buffer.from(bytes.subarray(0, MAGIC.length)).toString('latin1');
  if (magic !== MAGIC) {
    throw new Error(`content store starts with ${JSON.stringify(magic)}, not ${MAGIC}`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const blockCount = view.getUint32(4, true);
  const entryCount = view.getUint32(8, true);
  const reserved = view.getUint32(12, true);
  if (reserved !== 0) {
    throw new Error(`content store header carries unknown value ${reserved}`);
  }
  const blocks = blocksOf(view, blockCount);
  const entriesStart = HEADER_SIZE + blockCount * BLOCK_SIZE;
  const entries = entriesOf(view, entriesStart, entryCount);
  const dataStart = entriesStart + entryCount * ENTRY_SIZE;
  let dataEnd = 0;
  for (const block of blocks) {
    dataEnd = Math.max(dataEnd, block.start + block.packed);
  }
  if (dataStart + dataEnd !== bytes.length) {
    throw new Error(
      `content store holds ${bytes.length} bytes, its tables account for ${dataStart + dataEnd}`,
    );
  }

  const decoded = new Map<number, Uint8Array>();

  const decode = (index: number): Uint8Array => {
    const cached = decoded.get(index);
    if (cached !== undefined) {
      return cached;
    }
    const block = blocks[index];
    if (block === undefined) {
      throw new Error(`content store has no block ${index}`);
    }
    if (block.codec !== CODEC_LZMA2) {
      throw new Error(`content store block ${index} uses unknown codec ${block.codec}`);
    }
    if (!FILTERS.has(block.filter)) {
      throw new Error(`content store block ${index} uses unknown filter ${block.filter}`);
    }
    if (block.hasDictionary) {
      throw new Error(
        `content store block ${index} needs a preset dictionary, which is not supported`,
      );
    }
    const packed = bytes.subarray(dataStart + block.start, dataStart + block.start + block.packed);
    const raw = decodeLzma2(packed, block.size, block.filter);
    decoded.set(index, raw);
    return raw;
  };

  return {
    read: (index, length) => {
      const entry = entries[index];
      if (entry === undefined) {
        throw new Error(`content store has no entry ${index}`);
      }
      if (entry.length !== length) {
        throw new Error(
          `content store entry ${index} holds ${entry.length} bytes, the module table says ${length}`,
        );
      }
      if (entry.length === 0) {
        return new Uint8Array(0);
      }
      const raw = decode(entry.block);
      if (entry.offset + entry.length > raw.length) {
        throw new Error(`content store entry ${index} runs past the end of block ${entry.block}`);
      }
      return raw.subarray(entry.offset, entry.offset + entry.length);
    },
  };
}
