/** The .pptx as a zip of parts with relationships. The file is untrusted: everything is capped here. */
import { Inflate, strFromU8 } from 'fflate';
import { MAX_SLIDES } from '../ops';
import { attr, kid, kids, relAttr } from './xml';

const MB = 2 ** 20;
/** Far above real decks (a rich one has a few hundred parts and a few MB of XML), low enough not to freeze the tab. */
const MAX_ENTRIES = 5000;
const MAX_XML = 8 * MB;
const MAX_XML_TOTAL = 40 * MB;
const MAX_TOTAL = 200 * MB;
/** `<` characters in one XML part, about two per element: a part of tiny tags makes a DOM many times its size. */
const MAX_TAGS = 200_000;

/** An error whose (Hungarian) message may be shown as is. */
export class SlidesError extends Error {}

const unreadable = () => new SlidesError('A fájl sérült, vagy nem PowerPoint-bemutató (.pptx).');

export interface Rel {
  id: string;
  /** Last segment of the relationship type, e.g. `slideLayout`. */
  type: string;
  /** Full path in the package; the raw URL when external. */
  target: string;
  external: boolean;
}

const isXml = (name: string) => /\.(xml|rels)$/i.test(name);

export const tooLarge = () => new SlidesError('A bemutató túl nagy vagy túl összetett, nem nyitható meg.');

/** Inflates one entry; stops as soon as it gives more than it declared. */
function inflate(packed: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let length = 0;
  const stream = new Inflate((chunk) => {
    if (length + chunk.length > size) throw tooLarge();
    out.set(chunk, length);
    length += chunk.length;
  });
  // Deflate grows at most 1032x, so a lying entry costs at most 8 MB of work before it is caught.
  const STEP = 8192;
  for (let at = 0; at === 0 || at < packed.length; at += STEP) stream.push(packed.subarray(at, at + STEP), at + STEP >= packed.length);
  if (length !== size) throw unreadable();
  return out;
}

/**
 * Reads the zip by its central directory. fflate's own unzipSync cannot stop an entry that unpacks to more
 * than it declares. Limits cover every entry, also unwanted ones, so a deck that opens can also be exported.
 */
function readZip(bytes: Uint8Array, wanted: (name: string) => boolean): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  const u64 = (at: number) => Number(view.getBigUint64(at, true));

  let end = bytes.length - 22;
  while (u32(end) !== 0x06054b50) if (--end < 0 || bytes.length - end > 65_557) throw unreadable();
  let count = u16(end + 10), at = u32(end + 16);
  if (end >= 20 && u32(end - 20) === 0x07064b50) {
    const zip64 = u64(end - 12);
    count = u64(zip64 + 32);
    at = u64(zip64 + 48);
  }
  if (count > MAX_ENTRIES) throw tooLarge();

  const entries: { name: string; method: number; packed: number; size: number; offset: number }[] = [];
  let packedTotal = 0, total = 0, xml = 0;
  for (let i = 0; i < count; i++) {
    if (u32(at) !== 0x02014b50) throw unreadable();
    const flags = u16(at + 8), method = u16(at + 10), nameEnd = at + 46 + u16(at + 28), extraEnd = nameEnd + u16(at + 30);
    const name = strFromU8(bytes.subarray(at + 46, nameEnd), !(flags & 0x800));
    const fields = [u32(at + 24), u32(at + 20), u32(at + 42)];
    for (let x = nameEnd; x + 4 <= extraEnd; x += 4 + u16(x + 2)) {
      if (u16(x) !== 1) continue;
      let value = x + 4;
      fields.forEach((v, k) => { if (v === 0xffffffff) { fields[k] = u64(value); value += 8; } });
    }
    const [size, packed, offset] = fields as [number, number, number];
    at = extraEnd + u16(at + 32);
    packedTotal += packed;
    total += size;
    if (isXml(name)) xml += size;
    // More packed bytes than the file has = overlapping entries.
    if (packedTotal > bytes.length || total > MAX_TOTAL || xml > MAX_XML_TOTAL || (isXml(name) && size > MAX_XML)) throw tooLarge();
    if (flags & 1 || (method !== 0 && method !== 8) || (method === 0 && size !== packed)) throw unreadable();
    entries.push({ name, method, packed, size, offset });
  }

  const files = new Map<string, Uint8Array>();
  for (const { name, method, packed, size, offset } of entries) {
    if (name.endsWith('/') || !wanted(name)) continue;
    if (u32(offset) !== 0x04034b50) throw unreadable();
    const from = offset + 30 + u16(offset + 26) + u16(offset + 28);
    if (from + packed > bytes.length) throw unreadable();
    const data = bytes.subarray(from, from + packed);
    files.set(name, method === 0 ? data.slice() : inflate(data, size));
  }
  return files;
}

export function parseXml(bytes: Uint8Array | undefined): Document {
  if (!bytes) throw unreadable();
  let tags = 0;
  for (const byte of bytes) if (byte === 0x3c) tags++;
  if (tags > MAX_TAGS) throw tooLarge();
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  const text = new TextDecoder(encoding).decode(bytes);
  // OOXML forbids DTDs; refusing them rules out entity bombs.
  if (/<!DOCTYPE/i.test(text)) throw unreadable();
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw unreadable();
  return doc;
}

export function serializeXml(doc: Document): Uint8Array {
  const body = new XMLSerializer().serializeToString(doc.documentElement);
  return new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n${body}`);
}

const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);

export const relsPath = (path: string): string => `${dirOf(path)}_rels/${path.slice(dirOf(path).length)}.rels`;

export function resolveTarget(from: string, target: string): string {
  const out: string[] = [];
  for (const part of (target.startsWith('/') ? target : dirOf(from) + target).split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

export function relativeTarget(from: string, to: string): string {
  const base = dirOf(from).split('/').slice(0, -1);
  const path = to.split('/');
  let same = 0;
  while (same < base.length && base[same] === path[same]) same++;
  return '../'.repeat(base.length - same) + path.slice(same).join('/');
}

export class Package {
  readonly files: Map<string, Uint8Array>;
  readonly presentationPath: string;
  /** Slides in file order; `id` is the shared model's `s<sldId>`. */
  readonly slides: { id: string; path: string }[] = [];
  private readonly docs = new Map<string, Document>();
  private readonly relCache = new Map<string, Rel[]>();

  constructor(bytes: Uint8Array, wanted: (name: string) => boolean = () => true) {
    try {
      this.files = readZip(bytes, wanted);
    } catch (error) {
      throw error instanceof SlidesError ? error : unreadable();
    }
    const main = this.rels('').find((r) => r.type === 'officeDocument');
    if (!main) throw unreadable();
    this.presentationPath = main.target;
    const rels = this.rels(main.target);
    for (const el of kids(kid(this.xml(main.target).documentElement, 'sldIdLst'), 'sldId')) {
      const path = rels.find((r) => r.id === relAttr(el))?.target;
      const id = `s${attr(el, 'id')}`;
      if (!path || !this.files.has(path) || !/^s\d{1,10}$/.test(id) || this.slides.some((s) => s.id === id)) throw unreadable();
      this.slides.push({ id, path });
      if (this.slides.length > MAX_SLIDES) throw new SlidesError(`A bemutató túl hosszú: legfeljebb ${MAX_SLIDES} dia lehet.`);
    }
    if (!this.slides.length) throw new SlidesError('A bemutatóban nincs egyetlen dia sem.');
  }

  /** The parsed part, shared between callers: read only. */
  xml(path: string): Document {
    let doc = this.docs.get(path);
    if (!doc) this.docs.set(path, (doc = parseXml(this.files.get(path))));
    return doc;
  }

  /** The relationships of a part as they are in the file; '' = the package itself. */
  rels(path: string): Rel[] {
    let rels = this.relCache.get(path);
    if (!rels) this.relCache.set(path, (rels = readRels(this.files, path)));
    return rels;
  }
}

export function readRels(files: Map<string, Uint8Array>, path: string): Rel[] {
  const bytes = files.get(relsPath(path));
  if (!bytes) return [];
  return kids(parseXml(bytes).documentElement, 'Relationship').map((el) => {
    const external = attr(el, 'TargetMode') === 'External';
    const raw = attr(el, 'Target') ?? '';
    let target = external ? raw : resolveTarget(path, raw.split('#')[0]!);
    if (!external && !files.has(target)) {
      try {
        const decoded = decodeURIComponent(target);
        if (files.has(decoded)) target = decoded;
      } catch { /* not percent-encoded */ }
    }
    return { id: attr(el, 'Id') ?? '', type: (attr(el, 'Type') ?? '').split('/').pop()!, target, external };
  });
}

/** The type of a raster image by its first bytes; the name in the package is not trusted. */
export function imageType(b: Uint8Array): 'png' | 'jpeg' | 'gif' | 'webp' | 'bmp' | undefined {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(0, 2) === 'BM') return 'bmp';
  return undefined;
}
