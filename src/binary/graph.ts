import type { ContentStore } from './content-store.ts';
import { openContentStore } from './content-store.ts';

const TRAILER = '\n---- Bun! ----\n';
const OFFSETS_SIZE = 32;
const RECORD_SIZE = 52;

const HEADER = {
  byteCount: 0,
  modulesOff: 8,
  modulesSize: 12,
  entryPointId: 16,
  flags: 28,
} as const;
const FIELD = {
  name: 0,
  source: 8,
  encoding: 48,
  loader: 49,
} as const;

const COMPILED_PROGRAM_BIT = 14;
const CONTENT_STORE_BIT = 15;

// https://github.com/oven-sh/bun/blob/bun-v1.4.5/src/resolver/standalone_module_graph.rs#L9
const LINKED_BYTECODE_REGION_COUNT = 6;

export const LOADER_JS = 1;
export const LOADER_FILE = 5;
export const LOADER_TEXT = 13;

export const ENCODING_LATIN1 = 1;
export const ENCODING_UTF16LE = 2;
const STORED_ENCODING_SHIFT = 3;

export const EMBED_PREFIX = '/$bunfs/root/';
export const ENTRY_FILE = 'entry.js';

interface Region {
  start: number;
  length: number;
}

export interface AppModule {
  name: string;
  text: string;
}

export type App = readonly [AppModule, ...AppModule[]];

export function embedName(name: string): string {
  return name.startsWith(EMBED_PREFIX) ? name.slice(EMBED_PREFIX.length) : name;
}

export function appBytes(app: App): number {
  return app.reduce((sum, module) => sum + module.text.length, 0);
}

export interface Module {
  name: string;
  contents: Uint8Array;
  loader: number;
  encoding: number;
}

interface Layout {
  bytes: Uint8Array;
  view: DataView;
  base: number;
  modulesOff: number;
  recordCount: number;
  entryPointId: number;
  store: ContentStore | undefined;
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function bufferOf(bytes: Uint8Array): Buffer {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function readRegion(bytes: Uint8Array, area: Region): Uint8Array {
  return bytes.subarray(area.start, area.start + area.length);
}

interface Chain {
  base: number;
  tableEnd: number;
  recordCount: number;
  flags: number;
}

function contentStoreOf(
  bytes: Uint8Array,
  view: DataView,
  { base, tableEnd, recordCount, flags }: Chain,
): ContentStore | undefined {
  const has = (bit: number): boolean => Math.floor(flags / 2 ** bit) % 2 === 1;
  if (!has(CONTENT_STORE_BIT)) {
    return undefined;
  }
  if (has(COMPILED_PROGRAM_BIT)) {
    throw new Error(
      'binary carries a compiled program record of unknown size before its content store',
    );
  }
  const u32 = (at: number): number => view.getUint32(base + at, true);
  let at = tableEnd;
  at += has(5) ? recordCount * 4 : 0;
  at += has(6) ? 4 + u32(at) * 12 : 0;
  at += has(7) ? 8 : 0;
  at += has(8) ? 4 : 0;
  at += has(9) ? 8 : 0;
  at += has(11) ? 12 + u32(at + 8) * 4 : 0;
  at += has(12) ? 8 : 0;
  at += has(13) ? 8 + LINKED_BYTECODE_REGION_COUNT * 4 : 0;
  return openContentStore(readRegion(bytes, { start: base + u32(at), length: u32(at + 4) }));
}

function layoutOf(bytes: Uint8Array): Layout {
  const trailerPos = bufferOf(bytes).lastIndexOf(TRAILER);
  if (trailerPos === -1) {
    throw new Error('Bun trailer not found: this is not a Bun standalone binary');
  }

  const view = viewOf(bytes);
  const offsetsPos = trailerPos - OFFSETS_SIZE;
  const byteCount = Number(view.getBigUint64(offsetsPos + HEADER.byteCount, true));
  const modulesOff = view.getUint32(offsetsPos + HEADER.modulesOff, true);
  const modulesSize = view.getUint32(offsetsPos + HEADER.modulesSize, true);
  if (modulesSize % RECORD_SIZE !== 0) {
    throw new Error(`module table is ${modulesSize} bytes, not a multiple of ${RECORD_SIZE}`);
  }
  const base = offsetsPos - byteCount;
  const recordCount = modulesSize / RECORD_SIZE;

  return {
    bytes,
    view,
    base,
    modulesOff,
    recordCount,
    entryPointId: view.getUint32(offsetsPos + HEADER.entryPointId, true),
    store: contentStoreOf(bytes, view, {
      base,
      tableEnd: modulesOff + modulesSize,
      recordCount,
      flags: view.getUint32(offsetsPos + HEADER.flags, true),
    }),
  };
}

function recordPosOf(layout: Layout, index: number): number {
  return layout.base + layout.modulesOff + index * RECORD_SIZE;
}

function fieldAt(layout: Layout, recordPos: number, field: number): Region {
  return {
    start: layout.view.getUint32(recordPos + field, true),
    length: layout.view.getUint32(recordPos + field + 4, true),
  };
}

function inGraph(layout: Layout, field: Region): Uint8Array {
  return readRegion(layout.bytes, { start: layout.base + field.start, length: field.length });
}

function nameOf(layout: Layout, recordPos: number): string {
  return bufferOf(inGraph(layout, fieldAt(layout, recordPos, FIELD.name))).toString('utf-8');
}

function contentsOf(layout: Layout, recordPos: number, name: string): Module {
  const stored = layout.view.getUint8(recordPos + FIELD.encoding);
  const source = fieldAt(layout, recordPos, FIELD.source);
  const loader = layout.view.getUint8(recordPos + FIELD.loader);
  if (stored < STORED_ENCODING_SHIFT) {
    return { name, contents: inGraph(layout, source), loader, encoding: stored };
  }
  if (stored >= 2 * STORED_ENCODING_SHIFT) {
    throw new Error(`embedded file ${name} carries unknown stored encoding ${stored}`);
  }
  if (layout.store === undefined) {
    throw new Error(`embedded file ${name} is in a content store the binary does not carry`);
  }
  return {
    name,
    contents: layout.store.read(source.start, source.length),
    loader,
    encoding: stored - STORED_ENCODING_SHIFT,
  };
}

export function readModules(bytes: Uint8Array): Module[] {
  const layout = layoutOf(bytes);
  const modules: Module[] = [];

  for (let index = 0; index < layout.recordCount; index += 1) {
    if (index === layout.entryPointId) {
      continue;
    }
    const recordPos = recordPosOf(layout, index);
    modules.push(contentsOf(layout, recordPos, nameOf(layout, recordPos)));
  }

  return modules;
}

function readAppModule(layout: Layout, recordPos: number): AppModule {
  const module = contentsOf(layout, recordPos, nameOf(layout, recordPos));
  if (module.encoding !== ENCODING_LATIN1) {
    throw new Error(
      `app module ${module.name} carries unexpected text encoding ${module.encoding}`,
    );
  }
  return { name: module.name, text: bufferOf(module.contents).toString('latin1') };
}

export function readApp(bytes: Uint8Array): App {
  const layout = layoutOf(bytes);
  let entry: AppModule | undefined;
  const chunks: AppModule[] = [];

  for (let index = 0; index < layout.recordCount; index += 1) {
    const recordPos = recordPosOf(layout, index);
    const isEntry = index === layout.entryPointId;
    if (!isEntry && layout.view.getUint8(recordPos + FIELD.loader) !== LOADER_JS) {
      continue;
    }
    const module = readAppModule(layout, recordPos);
    if (isEntry) {
      entry = module;
    } else {
      chunks.push(module);
    }
  }

  if (entry === undefined) {
    throw new Error('binary has no entry module');
  }

  return [entry, ...chunks];
}
