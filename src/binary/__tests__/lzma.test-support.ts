const PACKED = {
  text: '4AV/ALddABfgfIBiOMc0TFkj3E8WT0D6XEdGDEASOU6Vea8kZ8Y8memEoEFrzayQrjGzBVQLgHTYZpPUkaqCoi+GVTlVXfHTMkJfo8hJQICb043JCCU5vuEUbQFG+dByeuWYiEChmOA5cfxYVRK4N46buOpyoIHKNNfvaW3h24A7snnXvGJQM3X4AjtDsY3CruE5N3ctZsXNqcloMxOMgCZtCZ5RwrDs4kcZxzisrjMSyT8dQ02cM7I3dt2K4AA=',
  arm64:
    '4AD/AD5dACAALSgfD/zUH40LCtTipL8FDY16OcrdyC1J/xz12vJvPsvUB49Y6vYzBl+9Cj/YbNDoP3UatyXr4ZJBkHXAAA==',
  x86: '4AF/AE1dACqSDaTkvlPwD2LJAz2zUjbli+FFfjiYlHchN54Sf+udYQYneVbxKU8XhrqiCxJ2XKvw+IhuJG47OvBURIhiTwUcQOExICxk5QPJYbgAAA==',
} as const;

export interface Fixture {
  raw: Uint8Array;
  packed: Uint8Array;
}

function bytesOf(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, 'latin1'));
}

function fixture(raw: Uint8Array, packed: string): Fixture {
  return { raw, packed: new Uint8Array(Buffer.from(packed, 'base64')) };
}

function words(values: readonly number[]): Uint8Array {
  const buffer = Buffer.alloc(values.length * 4);
  for (const [index, value] of values.entries()) {
    buffer.writeUInt32LE(value, index * 4);
  }
  return new Uint8Array(buffer);
}

const requires = Array.from(
  { length: 40 },
  (_, index) => `var mod${index}=require("./chunk-0${index % 7}.js");`,
).join('');

const abortCheck =
  'export function isAbortError(err){return typeof err==="object"&&err!==null&&err.name==="AbortError"}\n';

export const sample = bytesOf(abortCheck.repeat(3));

const arm64Words = Array.from({ length: 64 }, (_, index) => {
  if (index % 5 === 0) {
    return 0x94_00_00_00 + 0x40 + index * 3;
  }
  if (index % 7 === 0) {
    return 0xb0_00_00_00 + 0x12 * 0x20 + 3;
  }
  return 0xd5_03_20_1f;
});

const x86Calls = Buffer.concat(
  Array.from({ length: 32 }, (_, index) => {
    const call = Buffer.from([0x55, 0x48, 0x89, 0xe5, 0xe8, 0, 0, 0, 0, 0x90, 0x90, 0xc3]);
    call.writeInt32LE(0x1_00 + index * 16, 5);
    return call;
  }),
);

export const liblzma = {
  text: fixture(bytesOf(`// @bun @bytecode\n${requires}`), PACKED.text),
  arm64: fixture(words(arm64Words), PACKED.arm64),
  x86: fixture(new Uint8Array(x86Calls), PACKED.x86),
} as const;

export const FILTER_X86 = 0x04;
export const FILTER_ARM64 = 0x0a;
const CODEC_LZMA2 = 2;

export function storedLzma2(raw: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  for (let at = 0; at < raw.length; at += 0x1_00_00) {
    const piece = raw.subarray(at, at + 0x1_00_00);
    const header = Buffer.alloc(3);
    header.writeUInt8(at === 0 ? 0x01 : 0x02, 0);
    header.writeUInt16BE(piece.length - 1, 1);
    chunks.push(header, piece);
  }
  return new Uint8Array(Buffer.concat([...chunks, Buffer.from([0])]));
}

export interface StoreBlock {
  packed: Uint8Array;
  size: number;
  codec?: number;
  filter?: number;
  dictionary?: number;
}

export interface StoreEntry {
  block: number;
  offset: number;
  length: number;
}

export function storeOf(blocks: readonly StoreBlock[], entries: readonly StoreEntry[]): Uint8Array {
  const header = Buffer.alloc(16);
  header.write('BGV2', 0, 'latin1');
  header.writeUInt32LE(blocks.length, 4);
  header.writeUInt32LE(entries.length, 8);

  let start = 0;
  const blockTable = Buffer.alloc(blocks.length * 16);
  for (const [index, block] of blocks.entries()) {
    const flags =
      (block.codec ?? CODEC_LZMA2) +
      (block.filter ?? 0) * 0x1_00 +
      (block.dictionary === undefined ? 0 : block.dictionary + 1) * 0x1_00_00;
    blockTable.writeUInt32LE(start, index * 16);
    blockTable.writeUInt32LE(block.packed.length, index * 16 + 4);
    blockTable.writeUInt32LE(block.size, index * 16 + 8);
    blockTable.writeUInt32LE(flags, index * 16 + 12);
    start += block.packed.length;
  }

  const entryTable = Buffer.alloc(entries.length * 12);
  for (const [index, entry] of entries.entries()) {
    entryTable.writeUInt32LE(entry.block, index * 12);
    entryTable.writeUInt32LE(entry.offset, index * 12 + 4);
    entryTable.writeUInt32LE(entry.length, index * 12 + 8);
  }

  return new Uint8Array(
    Buffer.concat([header, blockTable, entryTable, ...blocks.map((block) => block.packed)]),
  );
}
