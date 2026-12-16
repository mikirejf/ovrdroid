import { storedLzma2, storeOf } from './lzma.test-support.ts';

const TRAILER = '\n---- Bun! ----\n';
const RECORD_SIZE = 52;
const FLAG_CONTENT_STORE = 0x80_00;
const STORED_ENCODING_SHIFT = 3;

export interface Parts {
  name: string;
  source: string;
  bytecode?: string;
  moduleInfo?: string;
  loader?: number;
  encoding?: number;
}

const LOADER_JS = 1;
const LOADER_FILE = 5;
const LOADER_TEXT = 13;
const ENCODING_LATIN1 = 1;

interface Layout {
  entryPointId: number;
  prefix: Uint8Array;
  store?: Uint8Array;
}

function assemble(modules: readonly Parts[], { entryPointId, prefix, store }: Layout): Uint8Array {
  const blobs: Buffer[] = [];
  const records: Buffer[] = [];
  let cursor = 0;

  const place = (value: string | Uint8Array): [number, number] => {
    const blob = Buffer.from(value);
    const start = cursor;
    blobs.push(blob);
    cursor += blob.length;
    return [start, blob.length];
  };

  const storePointer = store === undefined ? undefined : place(store);

  for (const [index, parts] of modules.entries()) {
    const name = place(parts.name);
    const source: [number, number] =
      store === undefined ? place(parts.source) : [index, Buffer.byteLength(parts.source)];
    const bytecode = place(parts.bytecode ?? '');
    const moduleInfo = place(parts.moduleInfo ?? '');

    const record = Buffer.alloc(RECORD_SIZE);
    const fields = [name, source, [0, 0], bytecode, moduleInfo, [0, 0]];
    for (const [field, [off, len]] of fields.entries()) {
      record.writeUInt32LE(off ?? 0, field * 8);
      record.writeUInt32LE(len ?? 0, field * 8 + 4);
    }
    const shift = store === undefined ? 0 : STORED_ENCODING_SHIFT;
    record.writeUInt8((parts.encoding ?? 0) + shift, 48);
    record.writeUInt8(parts.loader ?? LOADER_FILE, 49);
    records.push(record);
  }

  const modulesOff = cursor;
  const chain = Buffer.alloc(storePointer === undefined ? 0 : 8);
  if (storePointer !== undefined) {
    chain.writeUInt32LE(storePointer[0], 0);
    chain.writeUInt32LE(storePointer[1], 4);
  }
  const body = Buffer.concat([...blobs, ...records, chain]);

  const offsets = Buffer.alloc(32);
  offsets.writeBigUInt64LE(BigInt(body.length), 0);
  offsets.writeUInt32LE(modulesOff, 8);
  offsets.writeUInt32LE(records.length * RECORD_SIZE, 12);
  offsets.writeUInt32LE(entryPointId, 16);
  offsets.writeUInt32LE(store === undefined ? 0 : FLAG_CONTENT_STORE, 28);

  return new Uint8Array(Buffer.concat([prefix, body, offsets, Buffer.from(TRAILER)]));
}

export function build(
  modules: readonly Parts[],
  entryPointId = 0,
  prefix: Uint8Array = Buffer.alloc(64, 0x41),
): Uint8Array {
  return assemble(modules, { entryPointId, prefix });
}

export function buildStored(modules: readonly Parts[], entryPointId = 0): Uint8Array {
  const contents = modules.map((parts) => Buffer.from(parts.source));
  const raw = new Uint8Array(Buffer.concat(contents));
  let offset = 0;
  const entries = contents.map((content) => {
    const entry = { block: 0, offset, length: content.length };
    offset += content.length;
    return entry;
  });
  const store = storeOf([{ packed: storedLzma2(raw), size: raw.length }], entries);
  return assemble(modules, { entryPointId, prefix: Buffer.alloc(64, 0x41), store });
}

export const entry: Parts = {
  name: '/$bunfs/root/index.js',
  source: 'let a=1;',
  bytecode: 'BYTECODE-BLOB',
  moduleInfo: 'MODULE-INFO',
  loader: LOADER_JS,
  encoding: ENCODING_LATIN1,
};

export function chunk(name: string, source: string): Parts {
  return { name: `/$bunfs/root/${name}`, source, loader: LOADER_JS, encoding: ENCODING_LATIN1 };
}

export const ripgrep: Parts = { name: '/$bunfs/root/rg-kc7jt1ak.', source: 'RIPGREP-BYTES' };
export const skill: Parts = { name: '/$bunfs/root/SKILL.md-9e33f36r.asset', source: '# a skill' };
export const sidecars: Parts[] = [ripgrep, skill];

export const skillText: Parts = {
  name: '/$bunfs/root/SKILL-byzgh4q6.md',
  source: '# a text skill',
  loader: LOADER_TEXT,
  encoding: ENCODING_LATIN1,
};

export function text(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('utf-8');
}
